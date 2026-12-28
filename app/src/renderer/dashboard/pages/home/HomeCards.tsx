import type { DynamicsSummary, FogLabel, HistoryItem, Reminder, UsageSummary } from '@shared/types';
import { firstLine, formatClock, formatCount, formatDayHeading } from '../../../lib/format';
import { Skeleton } from '../../../ui/components';
import { ArrowIcon, BellIcon, TimerIcon } from '../../../ui/icons';
import { MODE_ICONS, MODE_LABELS } from '../../components/ModeBadge';
import { Sparkline } from '../../components/Sparkline';
import { currentOs, formattedDictateShortcut, usesFnKey } from '../../lib/shortcuts';
import { useSettings } from '../../state/settings-store';
import { PageError } from '../../shell/Page';

const FOG_SENTENCES: Readonly<Record<FogLabel, string>> = {
  steady: 'Your speech looks steady today.',
  'a-little-foggy': 'Your speech looks a little foggier than usual today.',
  foggy: 'Your speech looks foggier than usual today. Go easy on yourself.',
};

export function fogSentence(label: FogLabel): string {
  return FOG_SENTENCES[label];
}

interface Loadable<T> {
  readonly data: T | undefined;
  readonly error: string | null;
  readonly reload: () => void;
}

const LIST_COUNT = 7;
const AHEAD_COUNT = 4;

/** Clock time today, otherwise the day as well. */
export function when(iso: string, now: Date): string {
  const day = formatDayHeading(iso, now);
  return day === 'Today' ? formatClock(iso) : `${day}, ${formatClock(iso)}`;
}

function TodayCount({ usage }: { readonly usage: Loadable<UsageSummary> }) {
  if (usage.error) return <PageError message={usage.error} onRetry={usage.reload} />;
  const today = usage.data?.daily[usage.data.daily.length - 1];
  if (!today) return <Skeleton width={160} height={20} />;
  return (
    <p className="home-count tabular">
      <b>{formatCount(today.words)}</b> <span>words spoken</span> <b>{formatCount(today.sessions)}</b> <span>{today.sessions === 1 ? 'session today' : 'sessions today'}</span>
    </p>
  );
}

export function SpeechTrend({ dynamics }: { readonly dynamics: Loadable<DynamicsSummary> }) {
  const data = dynamics.data;
  let body;
  if (dynamics.error) body = <PageError message={dynamics.error} onRetry={dynamics.reload} />;
  else if (!data) body = <Skeleton height={96} />;
  else if (!data.baselineReady || !data.latest) body = <p className="muted">Insights appear after a few days of talking with Leafy.</p>;
  else {
    body = (
      <>
        <p className="home-speech__sentence">{fogSentence(data.latest.label)}</p>
        <div className="home-speech__chart">
          <Sparkline values={data.daily.map((d) => d.fogIndex)} width={340} height={76} label="Fog index over the last 14 days. Lower is clearer." />
          <p aria-hidden><span>14 days ago</span><span>Today</span></p>
        </div>
        <p className="home-speech__note">Lower is clearer. Compared only with your own recent days. Not a diagnosis.</p>
      </>
    );
  }
  return (
    <section className="home-section" aria-labelledby="home-speech">
      <header className="home-section__head">
        <h2 id="home-speech">Your speech</h2>
        <a href="#/insights" className="home-more">See insights <ArrowIcon size={18} /></a>
      </header>
      {body}
    </section>
  );
}

interface ListProps<T> {
  readonly error: string | null;
  readonly reload: () => void;
  readonly now: Date;
  readonly items: readonly T[] | undefined;
}

export function RecentActivity({ items, error, reload, now, usage }: ListProps<HistoryItem> & { readonly usage: Loadable<UsageSummary> }) {
  const settings = useSettings();
  const os = currentOs();
  const useFn = usesFnKey(settings.hotkeys, os);
  const dictate = formattedDictateShortcut(settings.hotkeys, os);
  const emptyHint = useFn
    ? 'Nothing yet today. Hold fn and say something to get started.'
    : dictate
      ? `Nothing yet today. Press ${dictate} and say something to get started.`
      : 'Nothing yet today. Use your dictation shortcut and say something to get started.';
  const validItems = items?.filter((item) => item.status === 'ok' && Boolean((item.output || item.raw).trim())).slice(0, LIST_COUNT);
  let body;
  if (error) body = <PageError message={error} onRetry={reload} />;
  else if (!validItems) body = <div className="home-loading">{[0, 1, 2].map((i) => <Skeleton key={i} height={52} />)}</div>;
  else if (validItems.length === 0) body = <p className="muted">{emptyHint}</p>;
  else {
    body = (
      <ul className="home-list">
        {validItems.map((item) => {
          const Icon = MODE_ICONS[item.mode];
          return (
            <li key={item.id}>
              <a className="home-row lit" href={`#/history/${item.id}`}>
                <Icon size={24} />
                <span className="home-row__words">
                  <span className="home-row__text">{firstLine(item.mode === 'dictate' ? item.output || item.raw : item.raw, 200)}</span>
                  <span className="home-row__meta">{MODE_LABELS[item.mode]}{item.mode === 'dictate' && item.app ? ` in ${item.app.name}` : ''}</span>
                </span>
                <span className="home-row__time">{when(item.createdAt, now)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <section className="home-section" aria-labelledby="home-recent">
      <header className="home-section__head">
        <h2 id="home-recent">What you’ve said</h2>
        <TodayCount usage={usage} />
      </header>
      {body}
      <a href="#/history" className="home-more">See all history <ArrowIcon size={18} /></a>
    </section>
  );
}

/** Still to come, soonest first. */
export function upcomingOf(reminders: readonly Reminder[] | undefined, now: Date): readonly Reminder[] {
  return (reminders ?? [])
    .filter((r) => r.status === 'scheduled' && Date.parse(r.dueAt) >= now.getTime())
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
}

export function UpcomingReminders({ items: reminders, error, reload, now }: ListProps<Reminder>) {
  const [next, ...later] = upcomingOf(reminders, now).slice(0, AHEAD_COUNT);
  let body;
  if (error) body = <PageError message={error} onRetry={reload} />;
  else if (!reminders) body = <Skeleton height={88} />;
  else if (!next) body = <p className="muted">No reminders coming up. Say “remind me…” to Leafy to add one.</p>;
  else {
    body = (
      <ul className="home-ahead">
        {[next, ...later].map((r, i) => {
          const Icon = r.kind === 'timer' ? TimerIcon : BellIcon;
          return (
            <li key={r.id} data-next={i === 0 || undefined}>
              <Icon size={i === 0 ? 36 : 24} />
              <span className="home-ahead__text">{r.text}</span>
              <span className="home-ahead__time">{when(r.dueAt, now)}</span>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <section className="home-section" aria-labelledby="home-reminders">
      <header className="home-section__head">
        <h2 id="home-reminders">Coming up</h2>
        <a href="#/notes" className="home-more">Notes &amp; reminders <ArrowIcon size={18} /></a>
      </header>
      {body}
    </section>
  );
}
