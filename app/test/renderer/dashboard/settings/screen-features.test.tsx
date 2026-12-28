// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsPage } from '../../../../src/renderer/dashboard/pages/settings/SettingsPage';
import { parseExclusions, trailRetentionOptions, validateExclusions } from '../../../../src/renderer/dashboard/pages/settings/model/settings-model';
import type { MockBridge } from '../../../../src/renderer/lib/mock-bridge';
import { parseRoute } from '../../../../src/renderer/lib/router';
import { renderUi, setupBridge } from '../helpers';

describe('"Where was I?" and Leafy Guide in Settings', () => {
  let bridge: MockBridge;
  beforeEach(() => { bridge = setupBridge(); });
  afterEach(() => {
    cleanup();
    bridge.dispose();
  });
  const toggle = (name: RegExp) => screen.getByRole('switch', { name });

  it('starts with both off, and shows AI consent only after switching on, itself off', async () => {
    renderUi(<SettingsPage route={parseRoute('/settings/privacy')} />);
    expect(toggle(/Keep track of where I am/).getAttribute('aria-checked')).toBe('false');
    expect(toggle(/Let Leafy point things out/).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('switch', { name: /Let my AI service/ })).toBeNull();

    fireEvent.click(toggle(/Keep track of where I am/));
    await waitFor(() => expect(toggle(/word the answer/).getAttribute('aria-checked')).toBe('false'));
    fireEvent.click(toggle(/Let Leafy point things out/));
    await waitFor(() => expect(toggle(/help find the button/).getAttribute('aria-checked')).toBe('false'));
  });

  it('shows what is kept and clears it', async () => {
    renderUi(<SettingsPage route={parseRoute('/settings/privacy')} />);
    fireEvent.click(toggle(/Keep track of where I am/));
    await screen.findByText('Safari: Riverside Pharmacy');
    fireEvent.click(screen.getByRole('button', { name: /Forget all of this now/ }));
    await screen.findByText('Nothing is kept right now.');
  });
});

describe('exclusions and retention', () => {
  it('reads a list, without blanks or repeats, and checks its limits', () => {
    expect(parseExclusions(' Messages, bank,, messages ')).toEqual(['Messages', 'bank']);
    expect(validateExclusions('Messages, bank')).toBeNull();
    expect(validateExclusions('x'.repeat(81))).toMatch(/80/);
    expect(validateExclusions(Array.from({ length: 51 }, (_, i) => `app${i}`).join(','))).toMatch(/50/);
  });

  it('keeps an unusual saved value selectable', () => {
    expect(trailRetentionOptions(3).map((option) => option.value)).toEqual(['1', '2', '3', '4', '8', '12']);
  });
});
