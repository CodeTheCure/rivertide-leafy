import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrontmostWindow } from '../../../src/main/os/extras';
import type { AppContext } from '../../../src/main/services';
import type { SettingsPatch } from '../../../src/shared/settings';
import type { HistoryItem } from '../../../src/shared/types';
import { createFakeContext } from '../agent/fake-context';

vi.mock('electron', () => ({ powerMonitor: { getSystemIdleTime: () => 0 } }));
const { createTrailService, POLL_MS, TRAIL_MESSAGES } = await import('../../../src/main/trail');

const PAGES = { name: 'Pages', bundleId: 'com.apple.iWork.Pages', pid: 5, title: 'Letter to insurance' };
const VAULT = { name: '1Password', bundleId: 'com.1password.1password', pid: 6, title: 'Bank login' };
const HOUR = 3_600_000;

function setup(trail: SettingsPatch['trail'] = { enabled: true }, services: Partial<Record<keyof AppContext, unknown>> = {}) {
  let front: FrontmostWindow = PAGES;
  let idle = 0;
  const askTitle = vi.fn(async () => front);
  const askApp = vi.fn(async () => ({ name: front.name, bundleId: front.bundleId, pid: front.pid }));
  const complete = vi.fn(async () => ({ text: 'You were in Pages with “Letter to insurance”. Shall I open Pages?', model: 'm' }));
  const fake = createFakeContext({
    settings: { trail }, os: { frontmostApp: askApp, extras: { frontmostWindow: askTitle, screen: null } } as never,
    services: { llm: { isConfigured: () => true, complete }, ...services },
  });
  const service = createTrailService(fake.ctx, { now: () => Date.now(), idleSeconds: () => idle });
  service.start();
  const change = (patch: SettingsPatch['trail']) => {
    fake.setSettings({ trail: patch });
    fake.bus.emit('settings:changed', fake.ctx.settings.get());
  };
  const texts = () => service.status().entries.map((entry) => entry.text);
  return { fake, service, askTitle, askApp, complete, change, texts, setFront: (next: FrontmostWindow) => { front = next; }, setIdle: (value: number) => { idle = value; } };
}
const pass = (ms = POLL_MS * 12) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 9, 15, 14, 0, 0) }));
afterEach(() => vi.useRealTimers());

describe('trail service', () => {
  it('is off by default: it looks at nothing and says so plainly', async () => {
    const { service, askApp, askTitle, texts } = setup({});
    await pass();
    expect(askTitle).not.toHaveBeenCalled();
    expect(texts()).toEqual([]);
    expect(await service.answer({ allowAi: true })).toEqual({ text: TRAIL_MESSAGES.off, reopen: null });
    expect(askApp).not.toHaveBeenCalled();
  });

  it('answers from the front window without any AI', async () => {
    const { service, complete } = setup();
    await pass();
    const answer = await service.answer({ allowAi: true });
    expect(answer.text).toContain('Letter to insurance');
    expect(answer.reopen?.name).toBe('Pages');
    expect(complete).not.toHaveBeenCalled();
  });

  it('never asks for the title of an excluded app', async () => {
    const { setFront, askTitle, texts } = setup();
    await pass(0);
    askTitle.mockClear();
    setFront(VAULT);
    await pass();
    expect(askTitle).not.toHaveBeenCalled();
    expect(texts()).toEqual(['Pages: Letter to insurance']);
  });

  it('drops a private window and an app that changed in between', async () => {
    const { askTitle, texts } = setup();
    askTitle.mockResolvedValue({ name: 'Google Chrome', bundleId: 'com.google.Chrome', pid: 9, title: 'Results - Google Chrome (Incognito)' });
    await pass();
    askTitle.mockResolvedValue(VAULT);
    await pass();
    expect(texts()).toEqual([]);
  });

  it('really forgets, including a look that was already under way', async () => {
    const { service, askTitle, texts } = setup();
    await pass(0);
    let finish: (value: FrontmostWindow) => void = () => undefined;
    askTitle.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await pass(POLL_MS);
    service.forget();
    finish(PAGES);
    await pass(0);
    expect(texts()).toEqual([]);
    expect((await service.answer({ allowAi: false })).text).toBe(TRAIL_MESSAGES.empty);
  });

  it('erases on switch-off, stops adding on pause, and drops newly excluded apps', async () => {
    const { change, texts, setFront } = setup();
    await pass(0);
    change({ paused: true });
    setFront({ ...PAGES, title: 'Another letter' });
    await pass();
    expect(texts()).toEqual(['Pages: Letter to insurance']);
    change({ paused: false, excluded: ['pages'] });
    await pass();
    expect(texts()).toEqual([]);
    change({ excluded: [] });
    await pass();
    expect(texts()).toHaveLength(1);
    change({ enabled: false });
    expect(texts()).toEqual([]);
  });

  it('clears old entries by itself, and records nothing while nobody is there', async () => {
    const { service, setIdle } = setup({ enabled: true, retentionHours: 1 });
    await pass();
    setIdle(500);
    await pass(HOUR - 5 * POLL_MS);
    expect(service.status().total).toBe(1);
    await pass(10 * POLL_MS);
    expect(service.status().total).toBe(0);
  });

  it('notes that something was dictated, never the words', async () => {
    const { fake, texts } = setup();
    const item = { mode: 'dictate', status: 'ok', raw: 'my secret words', output: 'My secret words.', app: { name: 'Mail', bundleId: 'com.apple.mail' } } as HistoryItem;
    fake.bus.emit('voice:completed', { item, stats: null as never });
    fake.bus.emit('voice:completed', { item: { ...item, app: { name: '1Password', bundleId: 'com.1password.1password' } }, stats: null as never });
    expect(texts().filter((text) => text.includes('dictated'))).toEqual(['You dictated something in Mail.']);
    expect(JSON.stringify(texts())).not.toContain('secret');
  });

  it('sends titles to the AI service only with consent, and falls back to its own words', async () => {
    const { service, change, complete } = setup();
    await pass();
    await service.answer({ allowAi: true });
    expect(complete).not.toHaveBeenCalled();
    change({ shareWithAi: true });
    await service.answer({ allowAi: false });
    expect(complete).not.toHaveBeenCalled();
    await service.answer({ allowAi: true });
    expect(complete).toHaveBeenCalledTimes(1);
    complete.mockRejectedValueOnce(new Error('offline'));
    expect((await service.answer({ allowAi: true })).text).toContain('Letter to insurance');
  });

  it('writes nothing to disk and is empty after stopping', async () => {
    const openStore = vi.fn();
    const { service } = setup({ enabled: true }, { openStore });
    await pass();
    service.stop();
    expect(openStore).not.toHaveBeenCalled();
    expect(service.status().total).toBe(0);
  });
});
