import { describe, expect, it, vi } from 'vitest';
import type { AgentEvent } from '../../../src/shared/types';
import type { AgentTurnRequest, AgentTurnResult, LlmProvider } from '../../../src/main/ai/llm/types';
import type { ProviderRegistry } from '../../../src/main/ai/llm/registry';
import { createAgentService } from '../../../src/main/agent';
import { OFFLINE_CAPABILITIES } from '../../../src/main/ai/prompts/agent';
import { createFakeContext } from './fake-context';

const NOW = new Date(2026, 9, 15, 14, 3, 0);

function registryWith(script: AgentTurnResult[] | null): { registry: ProviderRegistry; requests: AgentTurnRequest[] } {
  const requests: AgentTurnRequest[] = [];
  let index = 0;
  const provider: LlmProvider = {
    id: 'anthropic', complete: async () => ({ text: '', model: 'm' }), stream: async () => ({ text: '', model: 'm' }),
    agentTurn: async (request) => {
      requests.push(request);
      return script![Math.min(index++, script!.length - 1)];
    },
  };
  return {
    requests,
    registry: {
      get: () => provider,
      isProviderConfigured: () => script !== null,
      isRoleConfigured: () => script !== null,
      resolve: () => ({ provider, providerId: 'anthropic', model: 'claude-opus-5-5' }),
    },
  };
}

const events = (bus: { of(event: 'agent:event'): AgentEvent[] }) => bus.of('agent:event');

describe('createAgentService', () => {
  it('handles router intents instantly without an LLM', async () => {
    const fake = createFakeContext();
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const result = await agent.run('open Spotify', 'voice');

    expect(result).toMatchObject({ ok: true, reply: 'Opened Spotify.', actions: [{ tool: 'open_app', title: 'Open Spotify', ok: true }] });
    expect(fake.os.opened).toEqual(['Spotify']);
    expect(events(fake.bus).map((event) => event.type)).toEqual(['run-start', 'tool-start', 'tool-end', 'run-end']);
  });

  it('emits run-start synchronously so voice can bind to the run', () => {
    const fake = createFakeContext();
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const { runId } = agent.ask('what time is it', 'palette');

    expect(events(fake.bus)[0]).toEqual({ type: 'run-start', runId, input: 'what time is it', source: 'palette' });
  });

  it('explains what works offline when no AI key is configured', async () => {
    const fake = createFakeContext();
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const result = await agent.run('write me a poem about autumn', 'voice');

    expect(result).toMatchObject({ ok: false, reply: OFFLINE_CAPABILITIES });
  });

  it('waits for confirmation on risky router intents and runs on approval', async () => {
    const fake = createFakeContext();
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const pending = agent.run('quit Spotify', 'voice');
    await Promise.resolve();
    const confirm = events(fake.bus).find((event) => event.type === 'tool-confirm');
    expect(confirm).toBeDefined();
    if (confirm?.type !== 'tool-confirm') return;
    agent.confirm(confirm.runId, confirm.confirmation.callId, false);
    const result = await pending;

    expect(result.ok).toBe(false);
    expect(result.reply).toBe('Okay, I didn’t do it.');
  });

  it('declines a confirmation nobody answers', async () => {
    const fake = createFakeContext();
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW, confirmTimeoutMs: 10 });

    const result = await agent.run('lock the screen', 'voice');

    expect(result).toMatchObject({ ok: false, actions: [{ tool: 'lock_screen', ok: false }] });
  });

  it('runs the LLM loop with the stable system prompt and a trailing context message', async () => {
    const fake = createFakeContext({ settings: { profile: { name: 'Sam' } } });
    const { registry, requests } = registryWith([{ text: 'Here’s a short poem.', toolCalls: [], stop: 'end', native: null, model: 'claude-opus-5-5' }]);
    const agent = createAgentService(fake.ctx, { registry, now: () => NOW });

    const result = await agent.run('write me a poem', 'voice');

    expect(result).toMatchObject({ ok: true, reply: 'Here’s a short poem.' });
    expect(requests[0].system).toMatch(/You are Leafy/);
    expect(requests[0].system).not.toMatch(/2026/);
    expect(requests[0].messages[0]).toEqual({ role: 'user', text: 'write me a poem' });
    expect(requests[0].messages[1]).toMatchObject({ role: 'context' });
    expect((requests[0].messages[1] as { text: string }).text).toMatch(/Sam/);
    expect(requests[0].tools.map((tool) => tool.name)).toContain('open_app');
  });

  it('keeps the conversation for follow-ups', async () => {
    const fake = createFakeContext();
    const { registry, requests } = registryWith([{ text: 'Sure.', toolCalls: [], stop: 'end', native: null, model: 'm' }]);
    const agent = createAgentService(fake.ctx, { registry, now: () => NOW });

    await agent.run('tell me a joke', 'voice');
    await agent.run('another one', 'voice');

    expect(requests[1].messages.map((message) => message.role)).toEqual(['user', 'context', 'assistant', 'user', 'context']);
  });

  it('opens "the second one" from the last file search', async () => {
    const hits = [
      { path: '/Users/me/Documents/a.pdf', name: 'a.pdf', kind: 'pdf', modifiedAt: null },
      { path: '/Users/me/Documents/b.pdf', name: 'b.pdf', kind: 'pdf', modifiedAt: null },
    ];
    const fake = createFakeContext({ os: { files: { search: async () => hits, open: async () => undefined, reveal: () => undefined } } });
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const search = await agent.run('find my files about taxes', 'voice');
    const follow = await agent.run('open the second one', 'voice');

    expect(search.reply).toBe('I found 2 files. The best match is a.pdf.');
    // b.pdf does not exist on this machine, so the path check refuses it safely.
    expect(follow.actions[0]).toMatchObject({ tool: 'open_file', title: 'Open b.pdf' });
  });

  it('cancels a run', async () => {
    const fake = createFakeContext();
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const pending = agent.run('quit Spotify', 'voice');
    await Promise.resolve();
    const start = events(fake.bus)[0];
    agent.cancel(start.runId);

    expect((await pending).ok).toBe(false);
  });
});

const confirmations = (bus: { of(event: 'agent:event'): AgentEvent[] }) =>
  events(bus).flatMap((event) => (event.type === 'tool-confirm' ? [event.confirmation] : []));
const flush = () => new Promise((resolve) => setTimeout(resolve, 5));
const done = (text: string): AgentTurnResult => ({ text, toolCalls: [], stop: 'end', native: null, model: 'm' });
const calls = (name: string): AgentTurnResult => ({ text: '', toolCalls: [{ id: 'c1', name, input: {} }], stop: 'tool_use', native: null, model: 'm' });

function press(patch: Record<string, unknown> = {}) {
  const controller = new AbortController();
  const step = {
    title: 'Click “Send”', confirmText: 'Click the button “Send” in Mail?', mustConfirm: true, signal: controller.signal,
    run: vi.fn(async () => ({ ok: true, text: 'I clicked “Send”.' })), release: vi.fn(), ...patch,
  };
  return { step, controller, guide: { hasStep: () => true, preparePress: vi.fn(() => step), point: vi.fn(), dismiss: vi.fn(), stop: vi.fn() } };
}

describe('clicking for the person', () => {
  it('asks with the control\'s name even when "Click for you" is set to always', async () => {
    const { step, guide } = press();
    const fake = createFakeContext({ settings: { guide: { enabled: true }, agent: { toolPolicy: { press_on_screen: 'always' } } }, services: { guide } });
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const pending = agent.run('do it for me', 'voice');
    await flush();
    const [asked] = confirmations(fake.bus);
    expect(asked).toMatchObject({ title: 'Click “Send”', summary: 'Click the button “Send” in Mail?' });
    expect(step.run).not.toHaveBeenCalled();
    agent.confirm(asked.runId, asked.callId, true);

    expect(await pending).toMatchObject({ ok: true, reply: 'I clicked “Send”.', ephemeral: true });
    expect(guide.preparePress).toHaveBeenCalledWith({ byPerson: true, fromPalette: false });
    expect(step.release).toHaveBeenCalledTimes(1);
  });

  it('withdraws the question when the step is no longer valid', async () => {
    const { step, controller, guide } = press();
    const fake = createFakeContext({ settings: { guide: { enabled: true } }, services: { guide } });
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    const pending = agent.run('do it for me', 'voice');
    await flush();
    controller.abort();

    expect((await pending).ok).toBe(false);
    expect(step.run).not.toHaveBeenCalled();
    expect(step.release).toHaveBeenCalledTimes(1);
  });

  it('tells the guide when the model, not the person, chose to click', async () => {
    const { step, guide } = press();
    const fake = createFakeContext({ settings: { guide: { enabled: true, shareWithAi: true } }, services: { guide } });
    const agent = createAgentService(fake.ctx, { registry: registryWith([calls('press_on_screen'), done('Okay.')]).registry, now: () => NOW });

    const pending = agent.run('help me with this form somehow', 'voice');
    await flush();
    const [asked] = confirmations(fake.bus);
    agent.confirm(asked.runId, asked.callId, false);
    await pending;

    expect(guide.preparePress).toHaveBeenCalledWith({ byPerson: false, fromPalette: false });
    expect(step.run).not.toHaveBeenCalled();
  });
});

describe('screen and trail answers', () => {
  const answer = vi.fn(async () => ({ text: 'You were in Pages, with “Biopsy results” open. Shall I open Calendar so you can carry on?', reopen: { name: 'Calendar', bundleId: 'x' } }));
  const trail = { answer, start: vi.fn(), stop: vi.fn(), status: vi.fn(), forget: vi.fn() };

  it('offers these tools to the model only with the feature on and its own consent', async () => {
    const toolsFor = async (settings: Parameters<typeof createFakeContext>[0]) => {
      const { registry, requests } = registryWith([done('Hi.')]);
      await createAgentService(createFakeContext(settings).ctx, { registry, now: () => NOW }).run('tell me a story', 'voice');
      return requests[0].tools.map((tool) => tool.name);
    };
    const hidden = ['where_was_i', 'show_on_screen', 'press_on_screen'];
    for (const settings of [{}, { trail: { enabled: true }, guide: { enabled: true } }, { trail: { shareWithAi: true }, guide: { shareWithAi: true } }]) {
      const names = await toolsFor({ settings });
      hidden.forEach((name) => expect(names).not.toContain(name));
    }
    expect(await toolsFor({ settings: { trail: { enabled: true, shareWithAi: true }, guide: { enabled: true, shareWithAi: true } } })).toEqual(expect.arrayContaining(hidden));
  });

  it('answers without AI and never passes the answer on to a later AI request', async () => {
    const { registry, requests } = registryWith([done('Sure.')]);
    const agent = createAgentService(createFakeContext({ services: { trail } }).ctx, { registry, now: () => NOW });

    const result = await agent.run('where was I?', 'voice');
    expect(result.reply).toContain('Biopsy results');
    expect(result.ephemeral).toBe(true);
    expect(requests).toHaveLength(0);

    await agent.run('tell me a story', 'voice');
    expect(JSON.stringify(requests)).not.toContain('Biopsy');
  });

  it('forgets what the model itself read, too', async () => {
    const { registry, requests } = registryWith([calls('where_was_i'), done('You had Biopsy results open.'), done('Sure.')]);
    const agent = createAgentService(createFakeContext({ settings: { trail: { enabled: true, shareWithAi: true } }, services: { trail } }).ctx, { registry, now: () => NOW });

    expect((await agent.run('help me get going again', 'voice')).ephemeral).toBe(true);
    await agent.run('tell me a story', 'voice');

    expect(JSON.stringify(requests.at(-1))).not.toContain('Biopsy');
  });

  it('opens what it offered on a plain yes, once, and only right after', async () => {
    const fake = createFakeContext({ services: { trail } });
    const agent = createAgentService(fake.ctx, { registry: registryWith(null).registry, now: () => NOW });

    await agent.run('where was I?', 'voice');
    expect((await agent.run('yes please', 'voice')).reply).toBe('Opened Calendar.');
    await agent.run('yes', 'voice');
    expect(fake.os.opened).toEqual(['Calendar']);

    await agent.run('where was I?', 'voice');
    await agent.run('what time is it', 'voice');
    await agent.run('yes', 'voice');
    expect(fake.os.opened).toEqual(['Calendar']);

    await agent.run('where was I?', 'voice');
    expect((await agent.run('no thanks', 'voice')).reply).toBe('Okay.');
  });
});
