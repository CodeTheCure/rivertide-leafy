/**
 * Today from morning to midnight. Each bar is something you said (taller means longer), each bell is
 * something coming up, and Leafy stands at now. A picture for the pointer: the lists below say it all in words.
 */
import { LeafySprite, type LeafyMood } from '@rivertide/leafy';
import type { HistoryItem, Reminder } from '@shared/types';
import { dayKey, firstLine, formatClock } from '../../../lib/format';
import { navigate } from '../../../lib/router';
import { BellIcon, TimerIcon } from '../../../ui/icons';
import { barCells, dayPosition, daySpan, hourTicks } from './day';

const CELL = 6;
const BESIDE_LEAFY = 0.09;

interface DayStripProps {
  readonly now: Date;
  readonly items: readonly HistoryItem[];
  readonly reminders: readonly Reminder[];
  readonly mood: LeafyMood;
  readonly label: string;
  readonly reducedMotion: boolean;
  /** The pointer is on something: Home shows it in full where the greeting is. */
  readonly onHint: (hint: DayHint | null) => void;
  readonly onSettle?: (mood: LeafyMood) => void;
}

export interface DayHint {
  readonly time: string;
  readonly text: string;
}

export function DayStrip({ now, items, reminders, mood, label, reducedMotion, onHint, onSettle }: DayStripProps) {
  const today = dayKey(now);
  const said = items.filter((item) => dayKey(item.createdAt) === today);
  const span = daySpan([now, ...said.map((item) => new Date(item.createdAt))]);
  const here = dayPosition(now, span);
  // Anything due in the next few minutes would sit behind Leafy; the line above already says it.
  const ahead = reminders.filter((r) => dayKey(r.dueAt) === today && dayPosition(new Date(r.dueAt), span) > here + BESIDE_LEAFY);
  const pct = (value: number) => `${(value * 100).toFixed(2)}%`;

  return (
    <div className="day">
      <div className="day__track" aria-hidden onPointerLeave={() => onHint(null)}>
        <span className="day__past" style={{ width: pct(here) }} />
        {hourTicks(span).map((tick) => (
          <span key={tick.hour} className="day__tick" style={{ left: pct((tick.hour - span.from) / (span.to - span.from)) }}>{tick.label}</span>
        ))}
        {said.map((item) => {
          const at = dayPosition(new Date(item.createdAt), span);
          return (
            <span
              key={item.id}
              className="day__said"
              data-mode={item.mode}
              style={{ left: pct(at) }}
              onPointerEnter={() => onHint({ time: formatClock(item.createdAt), text: firstLine(item.output || item.raw, 150) })}
              onClick={() => navigate(`/history/${item.id}`)}
            >
              <i style={{ height: barCells(item.words) * CELL }} />
            </span>
          );
        })}
        {ahead.map((r) => {
          const at = dayPosition(new Date(r.dueAt), span);
          const Icon = r.kind === 'timer' ? TimerIcon : BellIcon;
          return (
            <span
              key={r.id}
              className="day__ahead"
              style={{ left: pct(at) }}
              onPointerEnter={() => onHint({ time: formatClock(r.dueAt), text: r.text })}
              onClick={() => navigate('/notes')}
            >
              <Icon size={36} />
            </span>
          );
        })}
      </div>
      <div className="day__leafy" style={{ left: `clamp(40px, ${pct(here)}, calc(100% - 40px))` }}>
        <LeafySprite mood={mood} scale={5} reducedMotion={reducedMotion} label={label} onSettle={onSettle} />
      </div>
    </div>
  );
}
