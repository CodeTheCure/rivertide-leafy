import { useState } from 'react';
import type { LeafyMood } from '@rivertide/leafy';
import { dayKey, greeting } from '../../../lib/format';
import { invoke } from '../../../lib/ipc';
import { Keys } from '../../../ui/components';
import { LightField } from '../../../ui/light/LightField';
import { usePresentation } from '../../app-context';
import { useIpcQuery, useNow } from '../../hooks/useIpc';
import { moodForPhase, phaseLabel, useVoiceSnapshot } from '../../hooks/useVoice';
import { PAGE_TITLE_ID, type PageComponentProps } from '../../shell/Page';
import type { Settings } from '@shared/settings';
import type { Platform } from '../../../lib/hooks/accelerator';
import { currentOs, formattedCommandShortcut, formattedDictateShortcut, usesFnKey } from '../../lib/shortcuts';
import { useSettings } from '../../state/settings-store';
import { DayStrip, type DayHint } from './DayStrip';
import { RecentActivity, SpeechTrend, UpcomingReminders, upcomingOf, when } from './HomeCards';
import { QuickActions } from './QuickActions';
import { TalkControl } from './TalkControl';
import { daylight } from './day';
import './home.css';

/** Enough to cover a talkative day on the strip; the list shows the latest few. */
const RECENT_COUNT = 60;
const FOG_DAYS = 14;

interface Tip {
  readonly text: string;
  readonly keys?: string;
}

export const TIPS: readonly Tip[] = [
  { text: 'Hold fn, speak, and let go. Leafy writes it where your cursor is.' },
  { text: 'Press fn twice quickly to keep listening hands-free. Press it again when you’re done.' },
  { text: 'Hold ctrl and fn to ask a question. The answer is pasted for you.' },
  { text: 'Hold shift and fn to ask Leafy to do something, like set a timer.' },
  { text: 'Open Leafy’s palette to search your notes, apps and files.', keys: 'palette' },
  { text: 'Press Esc any time to cancel what Leafy is doing.' },
  { text: 'Add names and medicines Leafy mishears in Knowledge → Dictionary.' },
];

export function tipsForPlatform(hotkeys: Settings['hotkeys'], os: Platform): readonly Tip[] {
  if (usesFnKey(hotkeys, os)) return TIPS;
  const dictate = formattedDictateShortcut(hotkeys, os);
  const command = formattedCommandShortcut(hotkeys, os);
  return [
    {
      text: dictate
        ? `Press ${dictate}, speak, and press it again when you’re done. Leafy writes it where your cursor is.`
        : 'Use your dictation shortcut, speak, and press it again when you’re done. Leafy writes it where your cursor is.',
    },
    {
      text: command
        ? `Press ${command} to ask Leafy to do something, like set a timer.`
        : 'Use your command shortcut to ask Leafy to do something, like set a timer.',
    },
    { text: 'Open Leafy’s palette to ask a question or search your notes, apps and files.', keys: 'palette' },
    { text: 'Press Esc any time to cancel what Leafy is doing.' },
    { text: 'Add names and medicines Leafy mishears in Knowledge → Dictionary.' },
  ];
}

/** Same tip all day, a different one tomorrow. */
export function tipForDay(date: Date, tips: readonly Tip[] = TIPS): Tip {
  const days = Math.floor(Date.parse(`${dayKey(date)}T00:00:00Z`) / 86_400_000);
  return tips[days % tips.length] as Tip;
}

const LONG_DATE = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function HomePage(_props: PageComponentProps) {
  const settings = useSettings();
  const { calm, reduceMotion = false } = usePresentation();
  const now = useNow();
  const voice = useVoiceSnapshot();
  const [restMood, setRestMood] = useState<LeafyMood>('idle');
  const usage = useIpcQuery(() => invoke('insights:usage', { days: 1 }), [], ['history']);
  const dynamics = useIpcQuery(() => invoke('insights:dynamics', { days: FOG_DAYS }), [], ['dynamics']);
  const recent = useIpcQuery(() => invoke('history:list', { limit: RECENT_COUNT }), [], ['history']);
  const reminders = useIpcQuery(() => invoke('reminders:list', undefined), [], ['reminders']);
  const [hint, setHint] = useState<DayHint | null>(null);
  const name = settings.profile.name.trim();
  const os = currentOs();
  const tip = tipForDay(now, tipsForPlatform(settings.hotkeys, os));
  const phase = voice?.phase ?? 'idle';
  const ahead = upcomingOf(reminders.data, now);
  const next = ahead[0];
  const heard = phase !== 'idle' && voice?.transcript ? voice.transcript : null;

  return (
    <div className="page page--scroll home">
      <header className="home-hero" data-calm={calm || undefined}>
        <LightField className="home-hero__light" quiet dawn={daylight(now)} listening={phase === 'listening'} reducedMotion={reduceMotion} />
        <div className="home-hero__top">
          <div className="home-hero__words">
            <h1 id={PAGE_TITLE_ID} className="home-hero__title" tabIndex={-1}>{`${greeting(now.getHours())}${name ? `, ${name}` : ''}`}</h1>
            <div className="home-hero__line" data-hint={hint ? true : undefined}>
              <p role="status">
                {heard ? `“${heard}”` : phase !== 'idle' ? phaseLabel(phase) : `${LONG_DATE.format(now)}${next ? `. Next: ${next.text}, ${when(next.dueAt, now)}` : ''}`}
              </p>
              {hint ? <p className="home-hero__hint" aria-hidden><b>{hint.time}</b> {hint.text}</p> : null}
            </div>
            <QuickActions compact={calm} />
          </div>
          <TalkControl voice={voice} reducedMotion={reduceMotion} />
        </div>
        <DayStrip
          now={now}
          items={calm ? [] : recent.data ?? []}
          reminders={ahead}
          onHint={setHint}
          mood={phase === 'idle' ? restMood : moodForPhase(phase)}
          label={`Leafy: ${phaseLabel(phase)}`}
          reducedMotion={reduceMotion}
          onSettle={phase === 'idle' ? setRestMood : undefined}
        />
      </header>
      <div className="home-body" data-calm={calm || undefined}>
        {calm ? null : <RecentActivity items={recent.data} error={recent.error} reload={recent.reload} now={now} usage={usage} />}
        <div className="home-side">
          <UpcomingReminders items={reminders.data} error={reminders.error} reload={reminders.reload} now={now} />
          {calm ? null : <SpeechTrend dynamics={dynamics} />}
        </div>
      </div>
      {calm ? null : (
        <p className="home-tip">
          <span className="visually-hidden">Tip: </span>
          {tip.text}
          {tip.keys === 'palette' ? <Keys keys={settings.hotkeys.palette} platform={os} /> : null}
        </p>
      )}
    </div>
  );
}
