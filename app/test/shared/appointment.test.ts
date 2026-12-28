import { describe, expect, it } from 'vitest';
import { appointmentText, buildAppointment, keptSections, questionsFromNotes } from '../../src/shared/appointment';
import type { Fact, Note } from '../../src/shared/types';

const NOW = new Date('2026-12-28T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const fact = (id: string, category: Fact['category'], label: string, value: string, days: number): Fact => ({
  id, category, label, value, source: 'dictation', sourceRef: null, pinned: false, createdAt: daysAgo(days), updatedAt: daysAgo(days),
});
const note = (title: string, body: string): Note => ({ id: title, title, body, pinned: false, source: 'manual', createdAt: daysAgo(1), updatedAt: daysAgo(1) });
const find = (sections: ReturnType<typeof buildAppointment>, id: string) => sections.find((section) => section.id === id)!.lines.map((line) => line.text);

describe('questionsFromNotes', () => {
  it('takes every line of a questions note, and only question marks from other notes', () => {
    const lines = questionsFromNotes([
      note('Questions for Dr. Ellis', '- Weekend contact number\n\n2. Can I travel?'),
      note('Tuesday', 'Slept badly.\nIs that the steroids?'),
      note('Again', 'can i travel?'),
    ]);
    expect(lines.map((line) => line.text)).toEqual(['Weekend contact number', 'Can I travel?', 'Is that the steroids?']);
  });
});

describe('buildAppointment', () => {
  const facts = [
    fact('1', 'symptom', 'Tingling fingers', 'Worse in the cold.', 3),
    fact('2', 'feeling', 'Worried', '', 40),
    fact('3', 'medication', 'Ondansetron', 'As needed.', 400),
    fact('4', 'person', 'Maya, sister', 'Drives on Tuesdays.', 1),
  ];

  it('limits how someone has been to the chosen time, but never medicines', () => {
    const month = buildAppointment({ facts, notes: [], rivertide: [], days: 30, now: NOW });
    expect(find(month, 'feeling')).toEqual(['Tingling fingers: Worse in the cold.']);
    expect(find(month, 'medicines')).toEqual(['Ondansetron: As needed.']);
    const all = buildAppointment({ facts, notes: [], rivertide: [], days: null, now: NOW });
    expect(find(all, 'feeling')).toEqual(['Tingling fingers: Worse in the cold.', 'Worried']);
  });

  it('never includes people or preferences', () => {
    const all = buildAppointment({ facts, notes: [], rivertide: [], days: null, now: NOW });
    expect(all.flatMap((section) => section.lines).some((line) => line.text.includes('Maya'))).toBe(false);
  });

  it('writes only what was kept', () => {
    const sections = buildAppointment({ facts, notes: [], rivertide: [{ id: 'r', text: 'Sleep: up at 3', at: daysAgo(2) }], days: 30, now: NOW });
    const text = appointmentText(keptSections(sections, new Set(['fact:3'])), 'For my appointment', () => 'Dec 25');
    expect(text).toBe('For my appointment\n\nHow I’ve been\n- Tingling fingers: Worse in the cold. (Dec 25)\n\nHealth notes from Rivertide\n- Sleep: up at 3 (Dec 25)');
  });
});
