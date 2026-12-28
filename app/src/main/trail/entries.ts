/**
 * The activity trail's data (pure): which app and window was in front, and what Leafy itself did.
 * No keystrokes, clipboard contents or pictures of the screen ever reach this module.
 */
import { truncate } from '../data/store';
import {
  isLeafyApp, isPasswordManager, isPasswordManagerTitle, isPrivateWindowTitle, isSystemGuard, type AppIdentity,
} from '../os/sensitive-apps';

export const MAX_ENTRIES = 400;
/** Longer than this without seeing the window means the person was away. */
export const MERGE_GAP_MS = 60_000;
const TITLE_MAX_CHARS = 80;
const HOUR_MS = 3_600_000;

export type TrailEventKind = 'dictation' | 'note' | 'reminder' | 'reminder-fired' | 'command';

export interface WindowEntry {
  readonly kind: 'window';
  readonly app: AppIdentity;
  readonly title: string;
  readonly startedAt: number;
  readonly lastSeenAt: number;
}

export interface EventEntry {
  readonly kind: 'event';
  readonly event: TrailEventKind;
  /** A note title, reminder text or action; empty for dictations (the words are never copied here). */
  readonly text: string;
  readonly app: string | null;
  readonly at: number;
}

export type TrailEntry = WindowEntry | EventEntry;

const CONTROL_AND_FORMAT = /[\p{Cc}\p{Cf}]/gu;
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One tidy line without the app's own name on the end ("Letter - Google Chrome" → "Letter"). */
export function cleanTitle(title: string, appName: string): string {
  const line = title.replace(/\s+/g, ' ').replace(CONTROL_AND_FORMAT, '').trim();
  const app = appName.trim();
  if (!app) return truncate(line, TITLE_MAX_CHARS);
  if (line.toLowerCase() === app.toLowerCase()) return '';
  const suffix = new RegExp(`\\s+[-–—|]\\s+[^-–—|]*${escapeRegExp(app)}.*$`, 'i');
  return truncate(line.replace(suffix, ''), TITLE_MAX_CHARS);
}

const listed = (excluded: readonly string[], ...values: readonly string[]): boolean =>
  excluded.map((term) => term.trim().toLowerCase()).filter(Boolean).some((term) => values.some((value) => value.toLowerCase().includes(term)));

/** Built-in exclusions always apply; `excluded` adds the person's own apps and words. */
export function isExcluded(app: AppIdentity & { readonly pid?: number }, title: string, excluded: readonly string[]): boolean {
  return isLeafyApp(app) || isPasswordManager(app) || isSystemGuard(app) || isPasswordManagerTitle(title) || isPrivateWindowTitle(title)
    || listed(excluded, app.name, app.bundleId, title);
}

export function isEventExcluded(event: Pick<EventEntry, 'text' | 'app'>, excluded: readonly string[]): boolean {
  return listed(excluded, event.text, event.app ?? '');
}

export function observeWindow(entries: readonly TrailEntry[], seen: { readonly app: AppIdentity; readonly title: string }, now: number): readonly TrailEntry[] {
  const index = entries.findLastIndex((entry) => entry.kind === 'window');
  const last = index >= 0 ? (entries[index] as WindowEntry) : null;
  const isSame = last !== null && last.app.name === seen.app.name && last.title === seen.title && now - last.lastSeenAt <= MERGE_GAP_MS;
  if (last && isSame) return entries.with(index, { ...last, lastSeenAt: now });
  const app = { name: seen.app.name, bundleId: seen.app.bundleId };
  return [...entries, { kind: 'window', app, title: seen.title, startedAt: now, lastSeenAt: now }];
}

export function addEvent(entries: readonly TrailEntry[], event: Omit<EventEntry, 'kind' | 'at'>, now: number): readonly TrailEntry[] {
  return [...entries, { kind: 'event', event: event.event, text: truncate(event.text, TITLE_MAX_CHARS), app: event.app, at: now }];
}

/** Forgets everything older than the retention window, and the oldest entries above the cap. */
export function prune(entries: readonly TrailEntry[], now: number, retentionHours: number): readonly TrailEntry[] {
  const cutoff = now - retentionHours * HOUR_MS;
  return entries
    .filter((entry) => (entry.kind === 'window' ? entry.lastSeenAt : entry.at) >= cutoff)
    .map((entry) => (entry.kind === 'window' && entry.startedAt < cutoff ? { ...entry, startedAt: cutoff } : entry))
    .slice(-MAX_ENTRIES);
}

export function withoutExcluded(entries: readonly TrailEntry[], excluded: readonly string[]): readonly TrailEntry[] {
  return entries.filter((entry) => (entry.kind === 'window' ? !isExcluded(entry.app, entry.title, excluded) : !isEventExcluded(entry, excluded)));
}
