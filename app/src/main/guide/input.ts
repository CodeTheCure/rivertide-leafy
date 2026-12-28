/** When the person's own mouse and keyboard stop Leafy Guide (pure). */
import type { UserInput } from '../os/extras';

/**
 * idle → reading → showing (highlight up, waiting for the person)
 *      showing → confirming (waiting for a yes) → acting → idle
 */
export type GuidePhase = 'idle' | 'reading' | 'showing' | 'confirming' | 'acting';

/**
 * `toLeafy`: the input went to Leafy itself (its shortcut, the palette, a Yes button), so it is an
 * answer rather than an interruption. Moving the mouse never removes a highlight: the person has to
 * be able to reach it. It does stop Leafy while it reads or clicks.
 */
export function shouldStop(phase: GuidePhase, input: UserInput, toLeafy: boolean): boolean {
  if (phase === 'idle' || toLeafy) return false;
  if (phase === 'reading' || phase === 'acting') return true;
  return input !== 'move';
}
