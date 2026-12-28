import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGuideService, RECHECK_MS, STEP_TTL_MS } from '../../../src/main/guide';
import { GUIDE_MESSAGES } from '../../../src/main/guide/messages';
import type { PressResult, ScreenControl, ScreenReading, UserInput } from '../../../src/main/os/extras';
import type { GuidePress, GuideReply } from '../../../src/main/services';
import type { SettingsPatch } from '../../../src/shared/settings';
import { createFakeContext } from '../agent/fake-context';

const control = (patch: Partial<ScreenControl>): ScreenControl => ({
  ref: 0, role: 'AXButton', subrole: '', label: 'Details', hint: '', secure: false, enabled: true, pressable: true, x: 50, y: 50, width: 80, height: 24, ...patch,
});
const REFILL = control({ ref: 1, label: 'Refill prescription' });
const MAP = control({ ref: 2, label: 'Pharmacy map', role: 'AXLink' });
const APP = { name: 'Safari', bundleId: 'com.apple.Safari', pid: 7 };

interface Options {
  readonly settings?: SettingsPatch['guide'];
  readonly controls?: readonly ScreenControl[];
  readonly app?: typeof APP;
  readonly title?: string;
  readonly platform?: string;
  readonly accessibility?: boolean;
}

function setup(options: Options = {}) {
  const log: string[] = [];
  const app = { current: options.app ?? APP };
  const title = { current: options.title ?? 'Pharmacy' };
  const controls = { current: options.controls ?? [REFILL, MAP] };
  let input: (kind: UserInput) => void = () => undefined;
  let lost: () => void = () => undefined;
  const pressResult = { current: 'pressed' as PressResult };
  const screen = {
    isReady: () => true,
    read: vi.fn(async (): Promise<ScreenReading> => {
      log.push('read');
      return { snapshot: 's1', app: app.current, window: { title: title.current, x: 0, y: 0, width: 800, height: 600 }, controls: controls.current };
    }),
    check: vi.fn(async ({ ref }: { ref: number }) => controls.current.find((item) => item.ref === ref) ?? null),
    press: vi.fn(async () => { log.push('press'); return pressResult.current; }),
    release: vi.fn(async () => undefined),
    watchInput: vi.fn(async (onInput: typeof input, onLost: typeof lost) => {
      log.push('watch');
      input = onInput;
      lost = onLost;
      return () => { log.push('unwatch'); };
    }),
  };
  const show = vi.fn(async (scene: { kind: string; tone?: string }) => { log.push(`show:${scene.tone ?? scene.kind}`); return true; });
  const guideWindow = { show, hide: vi.fn(() => { log.push('hide'); }), view: vi.fn(), painted: vi.fn(), isOverLeafy: vi.fn(() => false) };
  const palette = { show: vi.fn(), hide: vi.fn(), isVisible: vi.fn(() => false), resize: vi.fn() };
  const complete = vi.fn(async () => ({ text: '{"choice": 1}', model: 'm' }));
  const phase = { current: 'idle' };
  const fake = createFakeContext({
    settings: { guide: { enabled: true, ...options.settings } },
    os: { frontmostApp: async () => app.current, extras: { frontmostWindow: async () => ({ ...app.current, title: title.current }), screen } } as never,
    services: {
      windows: { guide: guideWindow, palette }, llm: { isConfigured: () => true, complete },
      permissions: { status: async () => ({ accessibility: options.accessibility ?? true }), request: vi.fn(), openSettings: vi.fn() },
      voice: { snapshot: () => ({ phase: phase.current }) }, platform: options.platform ?? 'darwin',
    },
  });
  const guide = createGuideService(fake.ctx);
  const run = (goal: string | null = 'refill prescription', fromPalette = false) => guide.point(goal, { signal: new AbortController().signal, fromPalette });
  const prepare = (byPerson = true) => guide.preparePress({ byPerson, fromPalette: false });
  return {
    fake, guide, screen, show, guideWindow, palette, complete, log, app, title, controls, pressResult, phase, run, prepare,
    touch: (kind: UserInput) => input(kind), loseHelper: () => lost(),
  };
}
const asPress = (value: GuidePress | GuideReply): GuidePress => {
  if ('ok' in value) throw new Error(`expected a step, got: ${value.text}`);
  return value;
};
const now = () => new AbortController().signal;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('pointing', () => {
  it('shows its notice and watches for input before it reads, then highlights and never presses', async () => {
    const t = setup();
    const reply = await t.run();
    expect(reply.ok).toBe(true);
    expect(reply.text).toContain('Refill prescription');
    expect(t.log.filter((entry) => entry !== 'hide')).toEqual(['show:reading', 'watch', 'read', 'show:highlight']);
    expect(t.screen.press).not.toHaveBeenCalled();
    expect(t.fake.bus.of('guide:active').at(-1)).toEqual({ active: true });
  });

  it.each([
    ['the feature is off', { settings: { enabled: false } }, GUIDE_MESSAGES.off],
    ['this is not a Mac', { platform: 'win32' }, GUIDE_MESSAGES.notHere],
    ['Accessibility is missing', { accessibility: false }, GUIDE_MESSAGES.needsPermission],
  ] as const)('reads nothing when %s', async (_name, options, text) => {
    const t = setup(options);
    expect(await t.run()).toEqual({ ok: false, text });
    expect(t.screen.read).not.toHaveBeenCalled();
    expect(t.fake.ctx.permissions.request).not.toHaveBeenCalled();
  });

  it('reads nothing when the notice cannot be shown or input cannot be watched', async () => {
    const hidden = setup();
    hidden.show.mockResolvedValue(false);
    expect((await hidden.run()).text).toBe(GUIDE_MESSAGES.cannotShow);
    expect(hidden.screen.read).not.toHaveBeenCalled();
    const blind = setup();
    blind.screen.watchInput.mockRejectedValue(new Error('no'));
    expect((await blind.run()).ok).toBe(false);
    expect(blind.screen.read).not.toHaveBeenCalled();
  });

  it.each([
    ['a password manager', { app: { name: '1Password', bundleId: 'com.1password.1password', pid: 3 } }],
    ['a web vault', { title: 'Bitwarden Web Vault' }],
    ['Leafy itself', { app: { name: 'Leafy', bundleId: 'org.codethecure.leafy', pid: 3 } }],
    ['a system permission prompt', { app: { name: 'UserNotificationCenter', bundleId: 'com.apple.UserNotificationCenter', pid: 3 } }],
  ])('never reads %s', async (_name, options) => {
    const t = setup(options);
    expect((await t.run()).ok).toBe(false);
    expect(t.screen.read).not.toHaveBeenCalled();
  });

  it.each(['key', 'click', 'scroll', 'move'] as const)('stops reading at once on a real %s', async (kind) => {
    const t = setup();
    t.screen.read.mockImplementation(async () => {
      t.touch(kind);
      return { snapshot: 's1', app: APP, window: { title: '', x: 0, y: 0, width: 800, height: 600 }, controls: [REFILL] };
    });
    expect((await t.run()).text).toBe(GUIDE_MESSAGES.stopped);
    expect(t.show).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'highlight' }));
  });

  it('removes the highlight on a key, but lets the mouse reach it', async () => {
    const t = setup();
    await t.run();
    t.touch('move');
    expect(t.fake.bus.of('guide:active').at(-1)).toEqual({ active: true });
    t.touch('key');
    expect(t.fake.bus.of('guide:active').at(-1)).toEqual({ active: false });
    expect(t.log.at(-1)).toBe('hide');
    expect(t.guide.hasStep()).toBe(true);
    await vi.advanceTimersByTimeAsync(STEP_TTL_MS + 1);
    expect(t.guide.hasStep()).toBe(false);
  });

  it('treats the talk shortcut as an answer, not an interruption', async () => {
    const t = setup();
    await t.run();
    t.phase.current = 'transcribing';
    t.touch('key');
    expect(t.fake.bus.of('guide:active').at(-1)).toEqual({ active: true });
  });

  it('follows a control that moves and lets go of one that changes', async () => {
    const t = setup();
    await t.run();
    t.controls.current = [{ ...REFILL, y: 90 }, MAP];
    await vi.advanceTimersByTimeAsync(RECHECK_MS);
    expect(t.show).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'highlight', target: expect.objectContaining({ y: 90 }) }));
    t.controls.current = [{ ...REFILL, label: 'Cancel prescription' }];
    await vi.advanceTimersByTimeAsync(RECHECK_MS);
    expect(t.fake.bus.of('guide:active').at(-1)).toEqual({ active: false });
  });

  it('keeps a newer step when the time of an older one runs out', async () => {
    const t = setup();
    await t.run();
    t.touch('key');
    await t.run('pharmacy map');
    await vi.advanceTimersByTimeAsync(STEP_TTL_MS + RECHECK_MS);
    expect(t.guide.hasStep()).toBe(true);
  });

  it('says when something is out of view, or missing', async () => {
    expect((await setup({ controls: [{ ...REFILL, y: 5000 }] }).run()).text).toBe(GUIDE_MESSAGES.outOfView('Refill prescription'));
    expect((await setup({ controls: [MAP] }).run('parking')).text).toBe(GUIDE_MESSAGES.notFound);
  });

  it('asks the AI service only with its own consent, and never about private windows', async () => {
    const without = setup({ controls: [MAP] });
    await without.run('parking');
    expect(without.complete).not.toHaveBeenCalled();
    const secret = setup({ controls: [MAP], settings: { shareWithAi: true }, title: 'Pharmacy - Google Chrome (Incognito)' });
    await secret.run('parking');
    expect(secret.complete).not.toHaveBeenCalled();
    const agreed = setup({ controls: [MAP], settings: { shareWithAi: true } });
    await agreed.run('parking');
    expect(agreed.complete).toHaveBeenCalledTimes(1);
  });

  it('uncovers the window first when asked from the palette, and answers through Leafy if it fails', async () => {
    const t = setup({ controls: [] });
    await t.run('refill', true);
    expect(t.palette.hide).toHaveBeenCalled();
    expect(t.fake.bus.of('leafy:cue').at(-1)).toMatchObject({ say: GUIDE_MESSAGES.notFound });
  });

  it('stops when it is switched off, when dismissed, and when the helper goes away', async () => {
    for (const end of ['off', 'dismiss', 'lost'] as const) {
      const t = setup();
      await t.run();
      if (end === 'off') {
        t.fake.setSettings({ guide: { enabled: false } });
        t.fake.bus.emit('settings:changed', t.fake.ctx.settings.get());
      } else if (end === 'dismiss') t.guide.dismiss('escape');
      else t.loseHelper();
      expect(t.guide.hasStep()).toBe(false);
      expect(t.fake.bus.of('guide:active').at(-1)).toEqual({ active: false });
    }
  });
});

describe('pressing', () => {
  it('names the control and the app, and insists on a yes for risky ones', async () => {
    const t = setup();
    await t.run();
    const step = asPress(t.prepare());
    expect(step.title).toBe('Click “Refill prescription”');
    expect(step.confirmText).toContain('“Refill prescription” in Safari');
    expect(step.mustConfirm).toBe(true);
  });

  it('lets a setting skip the question only for the person\'s own words about a harmless, highlighted control', async () => {
    const t = setup();
    await t.run('pharmacy map');
    const own = asPress(t.prepare(true));
    expect(own.mustConfirm).toBe(false);
    own.release();
    const model = asPress(t.prepare(false));
    expect(model.mustConfirm).toBe(true);
    model.release();
    t.touch('key'); // highlight gone, step still known
    expect(asPress(t.prepare(true)).mustConfirm).toBe(true);
  });

  it('presses that one control after showing its notice and watching afresh', async () => {
    const t = setup();
    await t.run('pharmacy map');
    t.log.length = 0;
    const reply = await asPress(t.prepare()).run(now());
    expect(reply).toEqual({ ok: true, text: GUIDE_MESSAGES.pressed('Pharmacy map') });
    expect(t.log.filter((entry) => entry !== 'hide' && entry !== 'unwatch')).toEqual(['show:acting', 'watch', 'press']);
    expect(t.screen.press).toHaveBeenCalledWith({ snapshot: 's1', ref: 2, pid: 7, role: 'AXLink', label: 'Pharmacy map' });
    expect(t.screen.press).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['changed its name', (t: ReturnType<typeof setup>) => { t.controls.current = [{ ...MAP, label: 'Delete account' }]; }],
    ['is gone', (t: ReturnType<typeof setup>) => { t.controls.current = []; }],
    ['is greyed out', (t: ReturnType<typeof setup>) => { t.controls.current = [{ ...MAP, enabled: false }]; }],
    ['became a password field', (t: ReturnType<typeof setup>) => { t.controls.current = [{ ...MAP, secure: true }]; }],
    ['is behind another app', (t: ReturnType<typeof setup>) => { t.app.current = { name: 'Mail', bundleId: 'com.apple.mail', pid: 8 }; }],
    ['is now in a vault page', (t: ReturnType<typeof setup>) => { t.title.current = 'Bitwarden Web Vault'; }],
  ])('presses nothing when the control %s', async (_name, change) => {
    const t = setup();
    await t.run('pharmacy map');
    const step = asPress(t.prepare());
    change(t);
    expect((await step.run(now())).ok).toBe(false);
    expect(t.screen.press).not.toHaveBeenCalled();
  });

  it('withdraws the question when the person takes over, and then presses nothing', async () => {
    const t = setup();
    await t.run('pharmacy map');
    const step = asPress(t.prepare());
    t.touch('click');
    expect(step.signal.aborted).toBe(true);
    expect((await step.run(now())).ok).toBe(false);
    expect(t.screen.press).not.toHaveBeenCalled();
  });

  it('stops between the yes and the press on a real mouse move', async () => {
    const t = setup();
    await t.run('pharmacy map');
    const step = asPress(t.prepare());
    t.screen.check.mockImplementation(async () => { t.touch('move'); return MAP; });
    expect((await step.run(now())).text).toBe(GUIDE_MESSAGES.stopped);
    expect(t.screen.press).not.toHaveBeenCalled();
  });

  it('counts a click on Leafy\'s own Yes button as an answer', async () => {
    const t = setup();
    await t.run('pharmacy map');
    const step = asPress(t.prepare());
    t.guideWindow.isOverLeafy.mockReturnValue(true);
    t.touch('click');
    expect(step.signal.aborted).toBe(false);
  });

  it('never presses in System Settings, but may point there', async () => {
    const t = setup({ app: { name: 'System Settings', bundleId: 'com.apple.systempreferences', pid: 4 }, controls: [MAP] });
    expect((await t.run('pharmacy map')).ok).toBe(true);
    expect(t.prepare()).toMatchObject({ ok: false });
  });

  it('does not claim success when the result is unclear', async () => {
    const t = setup();
    t.pressResult.current = 'unclear';
    await t.run('pharmacy map');
    expect(await asPress(t.prepare()).run(now())).toEqual({ ok: false, text: GUIDE_MESSAGES.press.unclear });
  });

  it('has nothing to press without a step, or once switched off', async () => {
    const t = setup();
    expect(t.prepare()).toEqual({ ok: false, text: GUIDE_MESSAGES.noStep });
    await t.run();
    t.fake.setSettings({ guide: { enabled: false } });
    expect(t.prepare()).toEqual({ ok: false, text: GUIDE_MESSAGES.off });
  });
});
