/**
 * `createTrailService(ctx)` — "Where was I?". While it is on, notes which app and window is in
 * front and what Leafy itself did, then answers with a short local summary.
 *
 * Privacy, enforced here:
 *  - off by default; turning it off erases the trail, pausing stops adding to it;
 *  - kept in memory only: no file, no backup copy, not in exports, gone when Leafy quits;
 *  - an excluded app is recognised by name first, and its window title is never asked for;
 *  - leaves this computer only with `trail.shareWithAi`, and only while answering.
 */
import { powerMonitor } from 'electron';
import type { Settings } from '../../shared/settings';
import type { AgentEvent, DataDomain, HistoryItem } from '../../shared/types';
import { errorMessage, lazyLogger } from '../data/store';
import { osExtras } from '../os/extras';
import { isLeafyApp, type AppIdentity } from '../os/sensitive-apps';
import type { AppContext, TrailAnswer, TrailService } from '../services';
import {
  addEvent, cleanTitle, isEventExcluded, isExcluded, observeWindow, prune, withoutExcluded, type EventEntry, type TrailEntry,
} from './entries';
import { acceptPhrase, buildTrailPrompt } from './phrase';
import { describeEntry, summarizeTrail, type TrailSummary } from './summary';

export const POLL_MS = 5000;
/** Nobody at the computer: the window in front isn't being worked on. */
const AWAY_SECONDS = 120;
const FRESH_CHANGE_MS = 5000;
const PHRASE_TIMEOUT_MS = 6000;
const STATUS_ENTRIES = 30;

export const TRAIL_MESSAGES = {
  off: '“Where was I?” is switched off, so I haven’t kept anything. You can turn it on in Settings, under Privacy & data.',
  paused: '“Where was I?” is paused, and there’s nothing kept from before. You can resume it in Settings, under Privacy & data.',
  empty: 'I don’t have anything from the last little while yet. Ask me again once you’ve been working for a few minutes.',
} as const;

/** Actions worth mentioning later. Notes, reminders and windows are noted from their own events. */
const NOTED_TOOLS: ReadonlySet<string> = new Set(['open_url', 'open_file', 'web_search', 'search_files', 'compose_email', 'run_shortcut']);

export interface TrailDeps {
  readonly now: () => number;
  readonly idleSeconds: () => number;
}

const electronDeps = (): TrailDeps => ({ now: Date.now, idleSeconds: () => powerMonitor.getSystemIdleTime() });

export function createTrailService(ctx: AppContext, depsOverride?: TrailDeps): TrailService {
  const deps = depsOverride ?? electronDeps();
  const log = lazyLogger(ctx, 'trail');
  const settings = (): Settings['trail'] => ctx.settings.get().trail;
  const isRecording = (): boolean => settings().enabled && !settings().paused;
  let entries: readonly TrailEntry[] = [];
  let timer: NodeJS.Timeout | null = null;
  let unsubscribe: readonly (() => void)[] = [];
  let polling = false;
  /** Bumped by `forget`, so a look that was already under way can't write into the fresh trail. */
  let generation = 0;
  const titles = new Map<string, string>(); // callId → what the person asked for, until it finishes

  const current = (): readonly TrailEntry[] => (entries = prune(entries, deps.now(), settings().retentionHours));

  function forget(): void {
    generation += 1;
    entries = [];
    titles.clear();
  }

  async function look(): Promise<void> {
    const mine = generation;
    const app = await ctx.os.frontmostApp();
    if (!app || isExcluded(app, '', settings().excluded)) return;
    const window = await osExtras(ctx.os)?.frontmostWindow?.();
    // The front app may have changed between the two questions.
    if (window && isExcluded(window, window.title, settings().excluded)) return;
    if (mine !== generation || !isRecording()) return;
    const seen = window ?? { ...app, title: '' };
    entries = observeWindow(current(), { app: seen, title: cleanTitle(seen.title, seen.name) }, deps.now());
  }

  async function poll(): Promise<void> {
    current(); // old entries go even while paused or away
    if (polling || !isRecording() || deps.idleSeconds() >= AWAY_SECONDS) return;
    polling = true;
    try {
      await look();
    } catch (error) {
      log().debug('could not see the front window', { error: errorMessage(error) });
    } finally {
      polling = false;
    }
  }

  function note(event: Omit<EventEntry, 'kind' | 'at'>): void {
    if (!isRecording() || isEventExcluded(event, settings().excluded)) return;
    entries = addEvent(current(), event, deps.now());
  }

  /** Dictations: that it happened and where, never the words. */
  function onVoice(item: HistoryItem): void {
    if (item.mode !== 'dictate' || item.status !== 'ok') return;
    if (item.app && isExcluded(item.app, '', settings().excluded)) return;
    note({ event: 'dictation', text: '', app: item.app?.name ?? null });
  }

  const isFresh = (iso: string): boolean => Math.abs(deps.now() - Date.parse(iso)) <= FRESH_CHANGE_MS;

  function onData(domain: DataDomain): void {
    if (!isRecording()) return;
    if (domain === 'notes') {
      const latest = [...ctx.notes.list()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      if (!latest || !isFresh(latest.updatedAt)) return;
      const last = entries.at(-1); // a note saves while it is being typed: one entry, not many
      if (last?.kind === 'event' && last.event === 'note') entries = entries.slice(0, -1);
      note({ event: 'note', text: latest.title, app: null });
    }
    if (domain === 'reminders') {
      const latest = [...ctx.reminders.list()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (latest && latest.status === 'scheduled' && isFresh(latest.createdAt)) note({ event: 'reminder', text: latest.text, app: null });
    }
  }

  function onAgent(event: AgentEvent): void {
    if (event.type === 'tool-start' && NOTED_TOOLS.has(event.tool) && isRecording()) titles.set(event.callId, event.title);
    if (event.type !== 'tool-end') return;
    const title = titles.get(event.callId);
    titles.delete(event.callId);
    if (title && event.ok) note({ event: 'command', text: title, app: null });
  }

  function onSettings(next: Settings): void {
    if (!next.trail.enabled) forget();
    else entries = withoutExcluded(current(), next.trail.excluded);
    syncTimer();
  }

  function syncTimer(): void {
    if (settings().enabled && !timer) {
      timer = setInterval(() => void poll(), POLL_MS);
      timer.unref?.();
      void poll();
    } else if (!settings().enabled && timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  async function frontApp(): Promise<AppIdentity | null> {
    const app = await ctx.os.frontmostApp().catch(() => null);
    return app && !isLeafyApp(app) ? app : null;
  }

  /** The model's wording, only with consent; the local summary on any doubt. */
  async function phrase(summary: TrailSummary, known: readonly TrailEntry[], signal?: AbortSignal): Promise<string> {
    if (!settings().shareWithAi || !ctx.llm.isConfigured('answer')) return summary.text;
    try {
      const prompt = buildTrailPrompt(summary, known);
      const limit = AbortSignal.timeout(PHRASE_TIMEOUT_MS);
      const result = await ctx.llm.complete('answer', {
        system: prompt.system, messages: [{ role: 'user', content: prompt.user }], signal: signal ? AbortSignal.any([signal, limit]) : limit,
      });
      return acceptPhrase(result.text, summary) ?? summary.text;
    } catch (error) {
      log().debug('using the local summary', { error: errorMessage(error) });
      return summary.text;
    }
  }

  return {
    start() {
      unsubscribe = [
        ctx.bus.on('voice:completed', ({ item }) => onVoice(item)),
        ctx.bus.on('data:changed', ({ domain }) => onData(domain)),
        ctx.bus.on('reminder:fired', (reminder) => note({ event: 'reminder-fired', text: reminder.text, app: null })),
        ctx.bus.on('agent:event', onAgent),
        ctx.bus.on('settings:changed', onSettings),
      ];
      syncTimer();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      unsubscribe.forEach((off) => off());
      unsubscribe = [];
      forget();
    },
    status() {
      const known = current();
      return {
        seesWindows: ctx.platform === 'darwin',
        total: known.length,
        entries: known.slice(-STATUS_ENTRIES).reverse().map((entry) => ({
          at: new Date(entry.kind === 'window' ? entry.lastSeenAt : entry.at).toISOString(), text: describeEntry(entry),
        })),
      };
    },
    forget,
    async answer({ allowAi, signal }): Promise<TrailAnswer> {
      if (!settings().enabled) return { text: TRAIL_MESSAGES.off, reopen: null };
      const known = current();
      const summary = summarizeTrail(known, { now: deps.now(), currentApp: await frontApp() });
      if (!summary) return { text: settings().paused ? TRAIL_MESSAGES.paused : TRAIL_MESSAGES.empty, reopen: null };
      return { text: allowAi ? await phrase(summary, known, signal) : summary.text, reopen: summary.reopen };
    },
  };
}
