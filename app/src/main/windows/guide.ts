/**
 * The Leafy Guide overlay: a transparent window over the display with the target. It is always
 * click-through and never takes focus, so it can't catch a click meant for the app underneath.
 * `show` resolves true only after the page reports it has painted, which is how Leafy makes sure
 * the "looking at this window" notice is visible before it reads anything.
 */
import { screen } from 'electron';
import type { BrowserWindow } from 'electron';
import type { GuideView } from '../../shared/types';
import type { GuideScene, ScreenRect } from '../services';
import { applyOverlayBehaviour, createSecureWindow, overlayOptions, sendIfLoaded, type WindowEnv } from './common';
import { relativeTo, type Point } from './geometry';

/** Generous: the first use also creates the window and loads its page. */
export const PAINT_TIMEOUT_MS = 4000;

export interface GuideController {
  show(scene: GuideScene): Promise<boolean>;
  hide(): void;
  view(): GuideView;
  painted(seq: number): void;
  current(): BrowserWindow | null;
  destroy(): void;
}

function viewOf(scene: GuideScene, seq: number, origin: Point): GuideView {
  if (scene.kind === 'status') return { kind: 'status', seq, tone: scene.tone, text: scene.text };
  return { kind: 'highlight', seq, text: scene.text, ...relativeTo(scene.target, origin) };
}

function displayFor(rect: ScreenRect | null) {
  if (!rect) return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  return screen.getDisplayMatching({
    x: Math.round(rect.x), y: Math.round(rect.y), width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)),
  });
}

export function createGuide(env: WindowEnv): GuideController {
  const win = createSecureWindow(env, 'guide', { ...overlayOptions(env.isMac, { width: 800, height: 600 }), enableLargerThanScreen: true }, { backgroundThrottling: false });
  applyOverlayBehaviour(win, 'screen-saver');
  win.setIgnoreMouseEvents(true); // for good: nothing in this window is ever clickable
  const alive = (): boolean => !win.isDestroyed();
  let seq = 0;
  let view: GuideView = { kind: 'hidden', seq };
  let waiting: { readonly seq: number; readonly done: (painted: boolean) => void } | null = null;

  const settle = (painted: boolean): void => {
    const current = waiting;
    waiting = null;
    current?.done(painted);
  };

  const waitForPaint = (wanted: number): Promise<boolean> => new Promise((resolve) => {
    const timer = setTimeout(() => settle(false), PAINT_TIMEOUT_MS);
    waiting = {
      seq: wanted,
      done: (painted) => {
        clearTimeout(timer);
        resolve(painted);
      },
    };
  });

  return {
    async show(scene) {
      settle(false); // a newer scene replaces one that hadn't appeared yet
      if (!alive()) return false;
      win.setBounds(displayFor(scene.kind === 'highlight' ? scene.target : scene.near).bounds);
      win.showInactive();
      seq += 1;
      // macOS may move the window below the menu bar: draw relative to where it really is.
      view = viewOf(scene, seq, win.getContentBounds());
      const painted = waitForPaint(seq);
      sendIfLoaded(win, 'guide:changed', view); // a page that is still loading asks for the view itself
      return (await painted) && alive() && win.isVisible();
    },
    hide() {
      settle(false);
      if (!alive() || view.kind === 'hidden') return;
      seq += 1;
      view = { kind: 'hidden', seq };
      sendIfLoaded(win, 'guide:changed', view);
      win.hide();
    },
    view: () => view,
    painted(paintedSeq) {
      if (waiting?.seq === paintedSeq) settle(true);
    },
    current: () => (alive() ? win : null),
    destroy() {
      settle(false);
      if (alive()) win.destroy();
    },
  };
}
