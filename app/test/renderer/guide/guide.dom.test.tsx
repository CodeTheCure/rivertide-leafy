// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuideView } from '../../../src/shared/types';
import { GuideApp } from '../../../src/renderer/guide/GuideApp';
import { CAPTION_GAP, EDGE, placeCaption } from '../../../src/renderer/guide/placement';
import type { MockBridge } from '../../../src/renderer/lib/mock-bridge';
import { setupBridge } from '../dashboard/helpers';

const VIEWPORT = { width: 1000, height: 800 };
const CAPTION = { width: 300, height: 60 };

describe('placeCaption', () => {
  it('goes below, above near the bottom edge, and inside a control that fills the screen', () => {
    expect(placeCaption({ x: 400, y: 100, width: 100, height: 30 }, CAPTION, VIEWPORT)).toEqual({ side: 'below', left: 300, top: 130 + CAPTION_GAP });
    expect(placeCaption({ x: 400, y: 750, width: 100, height: 30 }, CAPTION, VIEWPORT)).toEqual({ side: 'above', left: 300, top: 750 - CAPTION_GAP - 60 });
    expect(placeCaption({ x: 0, y: 0, width: 1000, height: 800 }, CAPTION, VIEWPORT).side).toBe('inside');
  });

  it('never leaves the display sideways', () => {
    expect(placeCaption({ x: 0, y: 100, width: 20, height: 20 }, CAPTION, VIEWPORT).left).toBe(EDGE);
    expect(placeCaption({ x: 980, y: 100, width: 20, height: 20 }, CAPTION, VIEWPORT).left).toBe(1000 - 300 - EDGE);
  });
});

describe('GuideApp', () => {
  let bridge: MockBridge;
  beforeEach(() => { bridge = setupBridge(); });
  afterEach(() => {
    cleanup();
    bridge.dispose();
  });

  const show = (view: GuideView) => bridge.emit('guide:changed', view);

  it('reports a view as painted only after drawing it, and has nothing to click', async () => {
    const invoke = vi.spyOn(bridge, 'invoke');
    const { container } = render(<GuideApp />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('guide:view', undefined));
    expect(invoke).not.toHaveBeenCalledWith('guide:painted', expect.anything());

    show({ kind: 'status', seq: 1, tone: 'reading', text: 'Leafy is looking at this window.' });
    await screen.findByText('Leafy is looking at this window.');
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('guide:painted', { seq: 1 }));
    expect(container.querySelectorAll('button, a, input')).toHaveLength(0);
  });

  it('draws the ring where main says and ignores an older view', async () => {
    const { container } = render(<GuideApp />);
    await screen.findByRole('status');
    show({ kind: 'highlight', seq: 5, text: 'Click “Refill” when you’re ready.', x: 10, y: 20, width: 30, height: 40 });
    await screen.findByText('Click “Refill” when you’re ready.');
    expect(container.querySelector<HTMLElement>('.gd-ring')?.style.cssText).toContain('left: 10px; top: 20px; width: 30px; height: 40px');
    show({ kind: 'hidden', seq: 4 });
    await Promise.resolve();
    expect(container.querySelector('.gd-ring')).toBeTruthy();
    show({ kind: 'hidden', seq: 6 });
    await waitFor(() => expect(container.querySelector('.gd-ring')).toBeNull());
  });
});
