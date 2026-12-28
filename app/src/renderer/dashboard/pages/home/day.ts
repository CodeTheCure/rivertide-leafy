/** Where things fall on today's strip. */
const DAY_STARTS = 6;
const DAY_ENDS = 24;

export interface DaySpan {
  readonly from: number;
  readonly to: number;
}

const hourOf = (date: Date): number => date.getHours() + date.getMinutes() / 60;

/** Six in the morning to midnight, stretched back for anyone up earlier. */
export function daySpan(times: readonly Date[]): DaySpan {
  const earliest = times.reduce((min, time) => Math.min(min, hourOf(time)), DAY_STARTS);
  return { from: Math.floor(earliest / 3) * 3, to: DAY_ENDS };
}

/** Position on the strip, 0 to 1. */
export function dayPosition(time: Date, span: DaySpan): number {
  return Math.min(1, Math.max(0, (hourOf(time) - span.from) / (span.to - span.from)));
}

export function hourTicks(span: DaySpan): readonly { readonly hour: number; readonly label: string }[] {
  const ticks = [];
  for (let hour = span.from; hour < span.to; hour += 3) {
    ticks.push({ hour, label: hour === 0 ? '12 AM' : hour === 12 ? 'Noon' : hour < 12 ? `${hour} AM` : `${hour - 12} PM` });
  }
  return ticks;
}

/** How light it is outside, roughly: 0.3 at night, 1 through the middle of the day. */
export function daylight(date: Date): number {
  const hour = hourOf(date);
  const up = (hour - 5) / 4;
  const down = (21 - hour) / 5;
  return 0.3 + 0.7 * Math.min(1, Math.max(0, Math.min(up, down)));
}

/** Bar height in whole pixels of Leafy's grid: longer talks stand taller. */
export function barCells(words: number): number {
  return Math.min(14, Math.max(3, Math.round(Math.sqrt(words) * 1.7)));
}
