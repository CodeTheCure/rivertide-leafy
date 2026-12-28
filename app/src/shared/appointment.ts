/**
 * The page a person takes to an appointment. Pure: it only picks and sorts words they already
 * saved. Nothing is rewritten or summarised, so nothing on it can be made up.
 */
import type { Fact, FactCategory, IsoDate, Note } from './types';

/** One health note read from Rivertide on this computer. */
export interface RivertideNote {
  readonly id: string;
  readonly text: string;
  readonly at: IsoDate;
}

export interface AppointmentLine {
  readonly id: string;
  readonly text: string;
  /** When it was last mentioned. Only shown where timing matters. */
  readonly at: IsoDate | null;
}

export type SectionId = 'questions' | 'feeling' | 'rivertide' | 'medicines' | 'background';

export interface AppointmentSection {
  readonly id: SectionId;
  readonly title: string;
  readonly lines: readonly AppointmentLine[];
}

export const QUESTIONS_NOTE_TITLE = 'Questions for my appointment';

export const SECTION_TITLES: Readonly<Record<SectionId, string>> = {
  questions: 'Questions I want to ask',
  feeling: 'How I’ve been',
  rivertide: 'Health notes from Rivertide',
  medicines: 'Medicines I take',
  background: 'Diagnosis and treatment',
};

const DAY_MS = 86_400_000;
const LIST_MARK = /^\s*(?:[-*•]|\d+[.)])\s+/;

const clean = (text: string): string => text.replace(LIST_MARK, '').replace(/\s+/g, ' ').trim();

/** Every line of a note titled "Questions…", and any line elsewhere that ends with a question mark. */
export function questionsFromNotes(notes: readonly Note[]): AppointmentLine[] {
  const seen = new Set<string>();
  const lines: AppointmentLine[] = [];
  for (const note of notes) {
    const isList = /\bquestions?\b/i.test(note.title);
    note.body.split('\n').forEach((raw) => {
      const text = clean(raw);
      const key = text.toLowerCase();
      if (!text || seen.has(key) || !(isList || text.endsWith('?'))) return;
      seen.add(key);
      lines.push({ id: `question:${key}`, text, at: null });
    });
  }
  return lines;
}

function factText(fact: Fact): string {
  const value = clean(fact.value);
  return value ? `${fact.label}: ${value}` : fact.label;
}

function factLines(facts: readonly Fact[], categories: readonly FactCategory[], dated: boolean): AppointmentLine[] {
  return facts
    .filter((fact) => categories.includes(fact.category))
    .sort((a, b) => (dated ? b.updatedAt.localeCompare(a.updatedAt) : a.label.localeCompare(b.label)))
    .map((fact) => ({ id: `fact:${fact.id}`, text: factText(fact), at: dated ? fact.updatedAt : null }));
}

export interface AppointmentInput {
  readonly facts: readonly Fact[];
  readonly notes: readonly Note[];
  readonly rivertide: readonly RivertideNote[];
  /** How far back to look for symptoms and feelings. Null means everything. */
  readonly days: number | null;
  readonly now: Date;
}

/** Sections in the order a short visit needs them. Empty ones are kept so the page can say so. */
export function buildAppointment({ facts, notes, rivertide, days, now }: AppointmentInput): readonly AppointmentSection[] {
  const from = days === null ? 0 : now.getTime() - days * DAY_MS;
  const recent = (line: AppointmentLine): boolean => line.at === null || Date.parse(line.at) >= from;
  const section = (id: SectionId, lines: readonly AppointmentLine[]): AppointmentSection => ({ id, title: SECTION_TITLES[id], lines });
  return [
    section('questions', questionsFromNotes(notes)),
    section('feeling', factLines(facts, ['symptom', 'feeling'], true).filter(recent)),
    section('rivertide', rivertide.map((note) => ({ id: `rivertide:${note.id}`, text: clean(note.text), at: note.at })).filter(recent)),
    section('medicines', factLines(facts, ['medication'], false)),
    section('background', factLines(facts, ['diagnosis', 'treatment'], false)),
  ];
}

/** Drops the lines the person left out, then any section with nothing in it. */
export function keptSections(sections: readonly AppointmentSection[], leftOut: ReadonlySet<string>): readonly AppointmentSection[] {
  return sections
    .map((section) => ({ ...section, lines: section.lines.filter((line) => !leftOut.has(line.id)) }))
    .filter((section) => section.lines.length > 0);
}

export function appointmentText(sections: readonly AppointmentSection[], heading: string, day: (iso: IsoDate) => string): string {
  const body = sections.map((section) =>
    [section.title, ...section.lines.map((line) => `- ${line.text}${line.at ? ` (${day(line.at)})` : ''}`)].join('\n'));
  return [heading, ...body].join('\n\n');
}
