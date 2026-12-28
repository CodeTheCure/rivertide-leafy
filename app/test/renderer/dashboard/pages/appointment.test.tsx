// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotesPage } from '../../../../src/renderer/dashboard/pages/notes/NotesPage';
import { parseRoute } from '../../../../src/renderer/lib/router';
import type { MockBridge } from '../../../../src/renderer/lib/mock-bridge';
import { renderUi, setupBridge } from '../helpers';

let bridge: MockBridge;
beforeEach(() => {
  window.localStorage.clear();
  bridge = setupBridge();
});
afterEach(() => {
  cleanup();
  bridge.dispose();
});

const open = async () => {
  const view = renderUi(<NotesPage route={parseRoute('/notes/appointment')} />);
  await screen.findByRole('heading', { name: 'For my appointment' });
  return view;
};
const printed = () => document.querySelector('.appt-print')!.textContent!;

describe('Appointment page', () => {
  it('gathers questions, symptoms and medicines', async () => {
    await open();
    expect(screen.getByRole('checkbox', { name: /Can I travel in November/ })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Tingling fingers/ })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Oxaliplatin/ })).toBeTruthy();
  });

  it('keeps an unticked line off the paper, and remembers it', async () => {
    const view = await open();
    expect(printed()).toContain('Worried about the scan');
    fireEvent.click(screen.getByRole('checkbox', { name: /Worried about the scan/ }));
    expect(printed()).not.toContain('Worried about the scan');
    view.unmount();
    await open();
    expect(printed()).not.toContain('Worried about the scan');
  });

  it('saves a new question as a note', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Add a question'), { target: { value: 'Is the tingling permanent' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('checkbox', { name: 'Is the tingling permanent' })).toBeTruthy();
    expect(bridge.getState().notes.some((note) => note.body.includes('Is the tingling permanent'))).toBe(true);
  });

  it('reads Rivertide only after being asked', async () => {
    const invoke = vi.spyOn(bridge, 'invoke');
    await open();
    expect(invoke.mock.calls.some(([channel]) => channel === 'appointment:rivertide')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Add health notes from Rivertide' }));
    const section = await screen.findByRole('region', { name: 'Health notes from Rivertide' });
    expect(within(section).getByRole('checkbox', { name: /3 AM/ })).toBeTruthy();
    await waitFor(() => expect(printed()).toContain('3 AM'));
  });
});
