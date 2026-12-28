/**
 * Reading and pressing controls for Leafy Guide: turns the native helper's Accessibility commands
 * into the typed, validated `ScreenAccess`. No Electron imports; the helper is injected.
 */
import { z } from 'zod';
import type { FrontmostWindow, PressResult, ScreenAccess, ScreenReading } from './extras';
import type { HelperCommand, HelperInputEvent } from './helper';

/** Walking a window has a 2 s budget in the helper, plus the wait for a browser's page. */
const READ_TIMEOUT_MS = 8000;
const PRESS_TIMEOUT_MS = 5000;

const text = z.string().max(4000);
const points = z.number().finite();
const ControlSchema = z.object({
  ref: z.number().int().nonnegative(), role: text, subrole: text, label: text, hint: text,
  secure: z.boolean(), enabled: z.boolean(), pressable: z.boolean(),
  x: points, y: points, width: points, height: points,
});
const AppSchema = z.object({ name: z.string(), bundleId: z.string(), pid: z.number().int() });
const ReadingSchema: z.ZodType<ScreenReading> = z.object({
  snapshot: z.string().min(1),
  app: AppSchema,
  window: z.object({ title: text, x: points, y: points, width: points, height: points }),
  controls: z.array(ControlSchema).max(1000),
});
const WindowSchema: z.ZodType<FrontmostWindow> = AppSchema.extend({ title: text });
const PressSchema = z.object({ result: z.enum(['pressed', 'unclear']) });

const PRESS_ERRORS: Readonly<Record<string, PressResult>> = {
  changed: 'changed', gone: 'gone', 'other-app': 'other-app', 'not-allowed': 'not-allowed', interrupted: 'interrupted',
  'accessibility-missing': 'not-allowed',
};

/** The parts of NativeHelper used here. */
export interface ScreenHelper {
  readonly isRunning: boolean;
  request<T>(cmd: HelperCommand, args?: Readonly<Record<string, unknown>>, timeoutMs?: number): Promise<T>;
  on(event: 'input', listener: (event: HelperInputEvent) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  off(event: 'input', listener: (event: HelperInputEvent) => void): unknown;
  off(event: 'exit', listener: () => void): unknown;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : '');

export async function readFrontmostWindow(helper: ScreenHelper): Promise<FrontmostWindow> {
  return WindowSchema.parse(await helper.request<unknown>('frontmostWindow'));
}

export function createScreenAccess(helper: ScreenHelper, isReady: () => boolean): ScreenAccess {
  let stopWatching: (() => void) | null = null;

  return {
    isReady,
    async read(pid) {
      return ReadingSchema.parse(await helper.request<unknown>('axRead', { pid }, READ_TIMEOUT_MS));
    },
    async check({ snapshot, ref }) {
      try {
        return ControlSchema.parse(await helper.request<unknown>('axCheck', { snapshot, ref }));
      } catch (error) {
        if (messageOf(error) === 'gone') return null;
        throw error;
      }
    },
    async press({ snapshot, ref, pid, role, label }) {
      try {
        return PressSchema.parse(await helper.request<unknown>('axPress', { snapshot, ref, pid, role, label }, PRESS_TIMEOUT_MS)).result;
      } catch (error) {
        const known = PRESS_ERRORS[messageOf(error)];
        if (known) return known;
        // Timed out or the helper went away: the press may or may not have happened.
        return 'unclear';
      }
    },
    async release() {
      if (helper.isRunning) await helper.request('axRelease');
    },
    async watchInput(onInput, onLost) {
      stopWatching?.();
      const input = (event: HelperInputEvent): void => onInput(event.kind);
      helper.on('input', input);
      helper.on('exit', onLost);
      const detach = (): void => {
        helper.off('input', input);
        helper.off('exit', onLost);
      };
      const stop = (): void => {
        if (stopWatching !== stop) return;
        stopWatching = null;
        detach();
        if (helper.isRunning) helper.request('watchInput', { on: false }).catch(() => undefined); // it exits with the helper
      };
      stopWatching = stop;
      try {
        await helper.request('watchInput', { on: true });
      } catch (error) {
        detach();
        if (stopWatching === stop) stopWatching = null;
        throw error;
      }
      return stop;
    },
  };
}
