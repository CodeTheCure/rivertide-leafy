/** Usage figures: the line of counts and the top-apps bar list. */
import type { UsageSummary } from '@shared/types';
import { formatCompact, formatCount, pluralize } from '../../../lib/format';
import { modeSplit, type LabelledCount, type RangeDays } from './series';

const PERCENT = 100;

/**
 * The counts as one line, not a row of tiles. There is no streak on purpose: a gap can simply mean
 * someone was too ill to talk.
 */
export function KpiRow({ usage, days }: { readonly usage: UsageSummary; readonly days: RangeDays }) {
  const counts = [
    { label: 'Words', text: formatCompact(usage.totals.words) },
    { label: 'Sessions', text: formatCount(usage.totals.sessions) },
    ...modeSplit(usage.totals).map((mode) => ({ label: mode.label, text: formatCount(mode.value) })),
  ];
  return (
    <div className="ins-counts">
      <dl>
        {counts.map((count) => (
          <div key={count.label}>
            <dt>{count.label}</dt>
            <dd>{count.text}</dd>
          </div>
        ))}
      </dl>
      <p>{`in the last ${days} days`}</p>
    </div>
  );
}

/** Horizontal bars with their values written out (the values are the point; bars just compare). `unit` is singular. */
export function BarList({ items, label, unit }: { readonly items: readonly LabelledCount[]; readonly label: string; readonly unit: string }) {
  const max = items.reduce((m, item) => Math.max(m, item.value), 0) || 1;
  return (
    <ul className="ins-bars" aria-label={label}>
      {items.map((item) => (
        <li key={item.label} className="ins-bars__row">
          <span className="ins-bars__name">{item.label}</span>
          <span className="ins-bars__value tabular">
            <span aria-hidden="true">{formatCount(item.value)}</span>
            <span className="visually-hidden">{pluralize(item.value, unit)}</span>
          </span>
          <span className="ins-bars__track" aria-hidden="true">
            <span className="ins-bars__bar" style={{ width: `${(item.value / max) * PERCENT}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
