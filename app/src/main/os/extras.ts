/**
 * OS capabilities beyond the frozen `OsServices` contract (system controls, media keys, Shortcuts,
 * notifications, clipboard reads, quitting apps). `createOsServices` returns them under `extras`;
 * consumers reach them through `osExtras(ctx.os)`, which returns null for plain/fake OsServices.
 * Contract change requested: fold these into `OsServices`.
 */
import type { AppEntry, OsServices } from '../services';
import type { FrontmostApp } from '../../shared/types';
import type { MediaControls } from './media';
import type { ShortcutsControls } from './shortcuts';
import type { SystemControls } from './system';

export interface FocusedTextInfo {
  readonly role: string;
  readonly value: string;
  readonly selectedText: string;
}

export interface FrontmostWindow extends FrontmostApp {
  /** Empty when Accessibility isn't allowed or the window has no title. */
  readonly title: string;
}

/** One control in a window: its name and place, never what is typed in it. Points, top-left origin. */
export interface ScreenControl {
  readonly ref: number;
  /** Accessibility role, e.g. "AXButton". */
  readonly role: string;
  readonly subrole: string;
  readonly label: string;
  /** The control's help text, when it has one. */
  readonly hint: string;
  /** A password field. */
  readonly secure: boolean;
  readonly enabled: boolean;
  readonly pressable: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ScreenReading {
  /** Refs are only valid together with this id. */
  readonly snapshot: string;
  readonly app: FrontmostApp;
  readonly window: { readonly title: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly controls: readonly ScreenControl[];
}

export interface ControlRef {
  readonly snapshot: string;
  readonly ref: number;
}

/** That something happened, never which key or where. */
export type UserInput = 'key' | 'click' | 'scroll' | 'move';

export type PressResult = 'pressed' | 'unclear' | 'changed' | 'gone' | 'other-app' | 'not-allowed' | 'interrupted';

/** Reading and pressing controls through the Accessibility API (macOS helper). */
export interface ScreenAccess {
  isReady(): boolean;
  read(pid: number): Promise<ScreenReading>;
  /** The control as it is now, or null when it is gone. */
  check(target: ControlRef): Promise<ScreenControl | null>;
  /** The helper compares role and name again, right before it presses. */
  press(target: ControlRef & { readonly pid: number; readonly role: string; readonly label: string }): Promise<PressResult>;
  /** Drops every ref the helper holds. */
  release(): Promise<void>;
  /**
   * Reports the person's own input from now on; `onLost` when it no longer can. Watching again
   * restarts it from this moment. Rejects when input can't be watched.
   */
  watchInput(onInput: (input: UserInput) => void, onLost: () => void): Promise<() => void>;
}

export interface OsExtras {
  /** The front app with its window title; null where unsupported. Never prompts for permission. */
  frontmostWindow(): Promise<FrontmostWindow | null>;
  /** Null on Windows and Linux. */
  readonly screen: ScreenAccess | null;
  readonly system: SystemControls;
  readonly media: MediaControls;
  readonly shortcuts: ShortcutsControls;
  notify(title: string, body: string): void;
  readClipboard(): Promise<string>;
  quitApp(entry: AppEntry): Promise<void>;
  focusedText(): Promise<FocusedTextInfo | null>;
  /** Opens `x-apple.systempreferences:` / `ms-settings:` style URLs that openUrl refuses. */
  openSettingsUrl(url: string): Promise<void>;
  /** Brings an app back to the front (macOS); false where unsupported. */
  activateApp(target: FrontmostApp | null): Promise<boolean>;
}

export interface LeafyOs extends OsServices {
  readonly extras: OsExtras;
}

export function osExtras(os: OsServices): OsExtras | null {
  const candidate = (os as Partial<LeafyOs>).extras;
  return candidate && typeof candidate === 'object' ? candidate : null;
}
