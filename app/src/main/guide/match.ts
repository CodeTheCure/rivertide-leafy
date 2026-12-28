/**
 * Finds the control that fits a request by comparing words (pure, offline). It would rather find
 * nothing than guess: an unsure answer goes to the person's AI service (with consent) or back to them.
 */
import type { ScreenControl } from '../os/extras';

const MIN_SCORE = 0.4;
const FIRST_WORD_WEIGHT = 1.4;
const STOP_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'my', 'your', 'our', 'this', 'that', 'these', 'some', 'to', 'for', 'of', 'on', 'in', 'at', 'with', 'from', 'and', 'or', 'it', 'is', 'are',
  'i', 'me', 'we', 'you', 'can', 'do', 'does', 'how', 'where', 'what', 'which', 'please', 'button', 'link', 'menu', 'tab', 'page', 'screen', 'window',
  'click', 'press', 'tap', 'go', 'get', 'find', 'want', 'need', 'new', 'up',
]);

const stem = (word: string): string => word.replace(/(?:ies)$/, 'y').replace(/(?<=[a-z]{3})(?:ings?|ed|es|s)$/, '').replace(/(?<=[a-z]{3})e$/, '');

export function keywords(text: string): readonly string[] {
  const plain = text.toLowerCase().normalize('NFKD').replace(/[\p{M}\p{Cf}'’]/gu, '')
    .replace(/\b(?:log|sign) in(?:to)?\b/g, 'login').replace(/\b(?:log|sign) (?:out|off)\b/g, 'logout').replace(/\bcheck out\b/g, 'checkout');
  return [...new Set((plain.match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !STOP_WORDS.has(word)).map(stem))];
}

/** Identifies a control the person was already shown, so "what's next" moves on. */
export const controlKey = (control: Pick<ScreenControl, 'role' | 'label'>): string => `${control.role}|${control.label}`;

function score(goal: readonly string[], control: ScreenControl): number {
  const label = keywords(control.label);
  if (label.length === 0) return 0;
  const weight = (index: number): number => (index === 0 ? FIRST_WORD_WEIGHT : 1);
  const total = goal.reduce((sum, _word, index) => sum + weight(index), 0);
  const found = goal.reduce((sum, word, index) => sum + (label.includes(word) ? weight(index) : 0), 0);
  const covered = label.filter((word) => goal.includes(word)).length / label.length;
  return found === 0 ? 0 : (found / total) * 0.7 + covered * 0.3;
}

export interface ControlMatch {
  readonly control: ScreenControl;
  /** How many controls have this same name (1 = only this one). */
  readonly alike: number;
}

export const countAlike = (control: ScreenControl, controls: readonly ScreenControl[]): number =>
  controls.filter((other) => controlKey(other) === controlKey(control)).length;

export function matchControl(goal: string, controls: readonly ScreenControl[], skip: ReadonlySet<string>): ControlMatch | null {
  const wanted = keywords(goal);
  if (wanted.length === 0) return null;
  let best: { readonly control: ScreenControl; readonly score: number } | null = null;
  for (const control of controls) {
    if (!control.enabled || skip.has(controlKey(control))) continue;
    const value = score(wanted, control);
    if (value >= MIN_SCORE && value > (best?.score ?? 0)) best = { control, score: value };
  }
  return best ? { control: best.control, alike: countAlike(best.control, controls) } : null;
}
