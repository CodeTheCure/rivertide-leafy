/**
 * "Where was I?" without any AI (pure): the last thing the person settled on, what came just
 * before, and one offer to go back to it. Three short sentences at most. The wording states what was
 * open and offers help; it never asks the person to recall anything or comments on them.
 */
import type { AppIdentity } from '../os/sensitive-apps';
import { humanTime } from '../ai/prompts/clock';
import type { EventEntry, TrailEntry, WindowEntry } from './entries';

/** A window counts as "what they were doing" after this long in front; shorter visits are passing. */
export const SETTLED_MS = 45_000;
const A_WHILE_AGO_MS = 10 * 60_000;
const RECENT_EVENT_MS = 30 * 60_000;

export interface TrailSummary {
  readonly text: string;
  /** The app Leafy offers to open again. */
  readonly reopen: AppIdentity | null;
}

export interface SummaryInput {
  readonly now: number;
  /** The app in front right now (null when that is Leafy, or unknown). */
  readonly currentApp: AppIdentity | null;
}

const duration = (entry: WindowEntry): number => entry.lastSeenAt - entry.startedAt;
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

function eventClause(event: EventEntry): string {
  switch (event.event) {
    case 'dictation': return `dictated something${event.app ? ` in ${event.app}` : ''}`;
    case 'note': return event.text ? `saved a note called “${event.text}”` : 'saved a note';
    case 'reminder': return `set a reminder: “${event.text}”`;
    case 'command': return `asked me to ${lowerFirst(event.text)}`;
    case 'reminder-fired': return `“${event.text}”`;
  }
}

function eventSentence(event: EventEntry, also: boolean): string {
  if (event.event === 'reminder-fired') return `A reminder ${also ? 'also ' : ''}came up: ${eventClause(event)}.`;
  return `You ${also ? 'also ' : ''}${eventClause(event)}.`;
}

function focusSentence(focus: WindowEntry, now: number): string {
  const place = `in ${focus.app.name}${focus.title ? `, with “${focus.title}” open` : ''}`;
  const isOld = now - focus.lastSeenAt > A_WHILE_AGO_MS;
  return isOld ? `Around ${humanTime(new Date(focus.lastSeenAt))}, you were ${place}.` : `You were ${place}.`;
}

const beforeSentence = (previous: WindowEntry): string =>
  previous.title ? `Before that, you had “${previous.title}” open in ${previous.app.name}.` : `Before that, you were in ${previous.app.name}.`;

function offerSentence(focus: WindowEntry, currentApp: AppIdentity | null): string {
  if (currentApp?.name === focus.app.name) return 'It’s still in front of you, so you could carry on from there, or I can open it again.';
  return `Shall I open ${focus.app.name} so you can carry on${focus.title ? ' with it' : ''}?`;
}

export function summarizeTrail(entries: readonly TrailEntry[], input: SummaryInput): TrailSummary | null {
  const windows = entries.filter((entry): entry is WindowEntry => entry.kind === 'window');
  const event = entries.filter((entry): entry is EventEntry => entry.kind === 'event').at(-1) ?? null;
  const focus = windows.findLast((entry) => duration(entry) >= SETTLED_MS) ?? windows.at(-1) ?? null;
  if (!focus) {
    return event ? { text: `${eventSentence(event, false)} You could pick up from there whenever you’re ready.`, reopen: null } : null;
  }
  const previous = windows.slice(0, windows.indexOf(focus)).findLast((entry) => duration(entry) >= SETTLED_MS) ?? null;
  const recentEvent = event && input.now - event.at <= RECENT_EVENT_MS ? event : null;
  const second = recentEvent ? eventSentence(recentEvent, true) : previous ? beforeSentence(previous) : null;
  const text = [focusSentence(focus, input.now), second, offerSentence(focus, input.currentApp)].filter(Boolean).join(' ');
  return { text, reopen: focus.app };
}

/** One line per entry, for the "what's kept" list in Settings and for the model (with consent). */
export function describeEntry(entry: TrailEntry): string {
  if (entry.kind === 'window') return entry.title ? `${entry.app.name}: ${entry.title}` : entry.app.name;
  return eventSentence(entry, false);
}
