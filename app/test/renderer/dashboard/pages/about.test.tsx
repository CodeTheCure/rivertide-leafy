// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AboutSection, CODE_THE_CURE_URL, PRIVACY_NOTE_URL,
} from '../../../../src/renderer/dashboard/pages/settings/sections/AboutSection';
import type { MockBridge } from '../../../../src/renderer/lib/mock-bridge';
import { renderUi, setupBridge } from '../helpers';

let bridge: MockBridge;

beforeEach(() => {
  bridge = setupBridge();
});

afterEach(() => {
  cleanup();
  bridge.dispose();
});

describe('AboutSection', () => {
  it('links to codethecure.app and its privacy page', async () => {
    const invoke = vi.spyOn(bridge, 'invoke');
    renderUi(<AboutSection />);
    await screen.findByText('2.0.0');

    expect(CODE_THE_CURE_URL).toBe('https://codethecure.app');
    expect(PRIVACY_NOTE_URL).toBe('https://codethecure.app/privacy');

    fireEvent.click(screen.getByRole('button', { name: /codethecure\.app/ }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('system:openExternal', { url: 'https://codethecure.app' }));

    fireEvent.click(screen.getByRole('button', { name: 'Privacy policy' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('system:openExternal', { url: 'https://codethecure.app/privacy' }));
  });
});
