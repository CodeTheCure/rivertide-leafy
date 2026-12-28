import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { HelperInputEvent } from '../../../src/main/os/helper';
import { parseHelperMessage } from '../../../src/main/os/helper';
import { createScreenAccess, readFrontmostWindow, type ScreenHelper } from '../../../src/main/os/screen';

const CONTROL = {
  ref: 0, role: 'AXButton', subrole: '', label: 'Refill', hint: '', secure: false, enabled: true, pressable: true, x: 1, y: 2, width: 3, height: 4,
};
const APP = { name: 'Safari', bundleId: 'com.apple.Safari', pid: 7 };
const PRESS = { snapshot: 's1', ref: 0, pid: 7, role: 'AXButton', label: 'Refill' };

function setup(answer: (cmd: string, args?: unknown) => unknown = () => ({})) {
  const emitter = new EventEmitter();
  const request = vi.fn(async (cmd: string, args?: unknown) => answer(cmd, args));
  const helper = Object.assign(emitter, { isRunning: true, request }) as unknown as ScreenHelper;
  return { emitter, request, helper, screen: createScreenAccess(helper, () => true) };
}
const failing = (message: string) => () => { throw new Error(message); };

describe('screen access through the native helper', () => {
  it('accepts a well-formed reading and refuses anything else', async () => {
    const reading = { snapshot: 's1', app: APP, window: { title: 'Pharmacy', x: 0, y: 0, width: 10, height: 10 }, controls: [CONTROL] };
    expect(await setup(() => reading).screen.read(7)).toEqual(reading);
    await expect(setup(() => ({ ...reading, controls: [{ ...CONTROL, x: 'left' }] })).screen.read(7)).rejects.toThrow();
    await expect(readFrontmostWindow(setup(() => APP).helper)).rejects.toThrow();
  });

  it('reports a control that is gone as null, and other trouble as an error', async () => {
    expect(await setup(failing('gone')).screen.check({ snapshot: 's1', ref: 0 })).toBeNull();
    await expect(setup(failing('timed out')).screen.check({ snapshot: 's1', ref: 0 })).rejects.toThrow();
  });

  it.each(['changed', 'gone', 'other-app', 'not-allowed', 'interrupted'] as const)('passes on the refusal %s', async (reason) => {
    expect(await setup(failing(reason)).screen.press(PRESS)).toBe(reason);
  });

  it('never claims a press it cannot vouch for', async () => {
    expect(await setup(() => ({ result: 'pressed' })).screen.press(PRESS)).toBe('pressed');
    expect(await setup(failing('axPress timed out')).screen.press(PRESS)).toBe('unclear');
    expect(await setup(() => ({ result: 'maybe' })).screen.press(PRESS)).toBe('unclear');
  });

  it('watches input until stopped, and reports when the helper goes away', async () => {
    const { emitter, request, screen } = setup();
    const onInput = vi.fn();
    const onLost = vi.fn();
    const stop = await screen.watchInput(onInput, onLost);
    emitter.emit('input', { kind: 'key' } satisfies HelperInputEvent);
    emitter.emit('exit');
    stop();
    emitter.emit('input', { kind: 'click' } satisfies HelperInputEvent);
    expect(onInput.mock.calls).toEqual([['key']]);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(request.mock.calls).toEqual([['watchInput', { on: true }], ['watchInput', { on: false }]]);
  });

  it('fails when watching cannot start, and leaves no listener behind', async () => {
    const { emitter, screen } = setup(failing('not running'));
    await expect(screen.watchInput(vi.fn(), vi.fn())).rejects.toThrow();
    expect(emitter.listenerCount('input')).toBe(0);
  });
});

describe('input lines from the helper', () => {
  it('knows the four kinds and nothing else', () => {
    expect(parseHelperMessage(JSON.stringify({ type: 'input', kind: 'scroll' }))).toEqual({ type: 'input', kind: 'scroll' });
    expect(parseHelperMessage(JSON.stringify({ type: 'input', kind: 'secret' }))).toBeNull();
    expect(parseHelperMessage(JSON.stringify({ type: 'input', kind: 'key', key: 'a' }))).toEqual({ type: 'input', kind: 'key' });
  });
});
