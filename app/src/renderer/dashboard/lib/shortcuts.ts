import type { Settings } from '@shared/settings';
import { formatAccelerator, type Platform } from '../../lib/hooks/accelerator';
import { platform } from '../../lib/ipc';

export function currentOs(): Platform {
  try {
    return platform();
  } catch {
    return 'darwin';
  }
}

export function usesFnKey(hotkeys: Settings['hotkeys'], os: Platform = currentOs()): boolean {
  return os === 'darwin' && hotkeys.useFn;
}

export function formattedDictateShortcut(hotkeys: Settings['hotkeys'], os: Platform = currentOs()): string {
  return formatAccelerator(hotkeys.dictate, os);
}

export function formattedCommandShortcut(hotkeys: Settings['hotkeys'], os: Platform = currentOs()): string {
  return formatAccelerator(hotkeys.command, os);
}
