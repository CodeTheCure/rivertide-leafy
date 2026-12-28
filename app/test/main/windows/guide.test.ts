import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DISPLAYS = [
  { bounds: { x: 0, y: 0, width: 1440, height: 900 } },
  { bounds: { x: -1920, y: 0, width: 1920, height: 1080 } },
];
const made: ReturnType<typeof fakeWindow>[] = [];

function fakeWindow() {
  let bounds = { x: 0, y: 0, width: 1, height: 1 };
  let isVisible = false;
  let isDestroyed = false;
  return {
    offsetY: 0,
    setBounds: vi.fn((next: typeof bounds) => { bounds = next; }),
    getContentBounds() { return { ...bounds, y: bounds.y + this.offsetY }; },
    showInactive: vi.fn(() => { isVisible = true; }),
    show: vi.fn(), focus: vi.fn(),
    hide: vi.fn(() => { isVisible = false; }),
    isVisible: () => isVisible, isDestroyed: () => isDestroyed, destroy: () => { isDestroyed = true; },
    setIgnoreMouseEvents: vi.fn(),
  };
}

vi.mock('electron', () => ({
  screen: {
    getCursorScreenPoint: () => ({ x: 5, y: 5 }),
    getDisplayNearestPoint: () => DISPLAYS[0],
    getDisplayMatching: (rect: { x: number }) => (rect.x < 0 ? DISPLAYS[1] : DISPLAYS[0]),
  },
}));
const sent = vi.fn();
vi.mock('../../../src/main/windows/common', () => ({
  createSecureWindow: () => {
    const win = fakeWindow();
    made.push(win);
    return win;
  },
  overlayOptions: () => ({}), applyOverlayBehaviour: vi.fn(), sendIfLoaded: (_win: unknown, _channel: string, view: unknown) => sent(view),
}));
const { createGuide, PAINT_TIMEOUT_MS } = await import('../../../src/main/windows/guide');

const target = { x: -1800, y: 200, width: 100, height: 30 };
const highlight = { kind: 'highlight', text: 'Here', target } as const;

beforeEach(() => {
  vi.useFakeTimers();
  sent.mockClear();
});
afterEach(() => vi.useRealTimers());

describe('the guide overlay window', () => {
  it('never takes clicks or focus', async () => {
    const guide = createGuide({ isMac: true } as never);
    const win = made.at(-1)!;
    const shown = guide.show(highlight);
    guide.painted(1);
    await shown;
    guide.hide();
    expect(win.setIgnoreMouseEvents.mock.calls).toEqual([[true]]);
    expect(win.showInactive).toHaveBeenCalled();
    expect(win.show).not.toHaveBeenCalled();
    expect(win.focus).not.toHaveBeenCalled();
  });

  it('covers the display with the target and allows for where macOS really put it', async () => {
    const guide = createGuide({ isMac: true } as never);
    const win = made.at(-1)!;
    win.offsetY = 25;
    const shown = guide.show(highlight);
    expect(win.setBounds).toHaveBeenCalledWith(DISPLAYS[1].bounds);
    expect(sent).toHaveBeenLastCalledWith({ kind: 'highlight', seq: 1, text: 'Here', x: 120, y: 175, width: 100, height: 30 });
    guide.painted(1);
    expect(await shown).toBe(true);
  });

  it('counts as shown only once that very scene was painted', async () => {
    const guide = createGuide({ isMac: true } as never);
    const first = guide.show(highlight);
    const second = guide.show({ kind: 'status', tone: 'reading', text: 'Looking', near: null });
    expect(await first).toBe(false);
    guide.painted(1); // late news about the first scene
    vi.advanceTimersByTime(PAINT_TIMEOUT_MS);
    expect(await second).toBe(false);
    const third = guide.show(highlight);
    guide.hide();
    expect(await third).toBe(false);
    expect(guide.view().kind).toBe('hidden');
  });
});
