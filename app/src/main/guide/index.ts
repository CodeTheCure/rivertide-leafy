/**
 * `createGuideService(ctx)` — Leafy Guide. Finds one control in the front window, highlights it and
 * waits. Presses it only through `preparePress`, which names the control for the confirmation.
 *
 * Order that never changes: notice on screen → input watch running → read. If either of the first
 * two can't be had, nothing is read or pressed. The person's own input stops it (see ./input).
 */
import type { VoicePhase } from '../../shared/types';
import { errorMessage, lazyLogger } from '../data/store';
import { osExtras, type ControlRef, type ScreenAccess, type ScreenControl, type ScreenReading, type UserInput } from '../os/extras';
import { isLeafyApp, isPrivateWindowTitle } from '../os/sensitive-apps';
import type { AppContext, GuidePress, GuideReply, GuideRunOptions, GuideService } from '../services';
import { rectsIntersect } from '../windows/geometry';
import { buildChoosePrompt, kindOfControl, MAX_CHOICES, parseChoice } from './choose';
import { shouldStop, type GuidePhase } from './input';
import { controlKey, countAlike, matchControl, type ControlMatch } from './match';
import { GUIDE_MESSAGES as SAY, highlightText, pointReply } from './messages';
import { isRiskyControl, pressRefusal, readRefusal, sameTarget, type GuideApp } from './risk';

/** After the highlight is gone, "do it for me" and "what's next" still work for this long. */
export const STEP_TTL_MS = 2 * 60_000;
export const RECHECK_MS = 1000;
const FRONT_APP_TRIES = 12;
const FRONT_APP_WAIT_MS = 100;
const CHOOSE_TIMEOUT_MS = 6000;
const VOICE_IN_USE: ReadonlySet<VoicePhase> = new Set(['listening', 'transcribing']);

interface Step {
  readonly goal: string;
  readonly app: GuideApp;
  readonly windowTitle: string;
  readonly snapshot: string;
  readonly control: ScreenControl;
  /** Controls already pointed at for this goal. */
  readonly seen: ReadonlySet<string>;
}

const reply = (ok: boolean, text: string): GuideReply => ({ ok, text });
const refOf = (step: Step): ControlRef => ({ snapshot: step.snapshot, ref: step.control.ref });
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** Ends a run early with something to tell the person. */
class GuideStop extends Error {}

export function createGuideService(ctx: AppContext): GuideService {
  const log = lazyLogger(ctx, 'guide');
  let phase: GuidePhase = 'idle';
  let step: Step | null = null;
  let run = new AbortController();
  let stopWatch: (() => void) | null = null;
  let recheckTimer: NodeJS.Timeout | null = null;
  let expiry: NodeJS.Timeout | null = null;
  let isSubscribed = false;

  const screen = (): ScreenAccess | null => osExtras(ctx.os)?.screen ?? null;

  function setPhase(next: GuidePhase): void {
    const wasActive = phase !== 'idle';
    phase = next;
    if (wasActive !== (next !== 'idle')) ctx.bus.emit('guide:active', { active: next !== 'idle' });
  }

  function clearStep(): void {
    if (expiry) clearTimeout(expiry);
    expiry = null;
    step = null;
    screen()?.release().catch((error: unknown) => log().debug('release failed', { error: errorMessage(error) }));
  }

  /** Stops whatever is going on, now. Keeps the step for a while unless told otherwise. */
  function halt(keepStep: boolean): void {
    run.abort();
    run = new AbortController();
    stopWatch?.();
    stopWatch = null;
    if (recheckTimer) clearInterval(recheckTimer);
    recheckTimer = null;
    ctx.windows.guide.hide();
    setPhase('idle');
    if (!keepStep || !step) clearStep();
    else {
      if (expiry) clearTimeout(expiry);
      expiry = setTimeout(clearStep, STEP_TTL_MS);
      expiry.unref?.();
    }
  }

  /** The person's shortcut, palette or Yes button: an answer to Leafy, not an interruption. */
  function isToLeafy(input: UserInput): boolean {
    // 'transcribing': the second press of the talk shortcut ends listening just before it is counted here.
    if (input === 'key') return VOICE_IN_USE.has(ctx.voice.snapshot().phase) || ctx.windows.palette.isVisible();
    return ctx.windows.guide.isOverLeafy();
  }

  function onInput(input: UserInput): void {
    if (shouldStop(phase, input, isToLeafy(input))) halt(true);
  }

  async function watch(access: ScreenAccess): Promise<void> {
    const mine = run.signal;
    const stop = await access.watchInput(onInput, () => halt(false));
    if (mine.aborted) stop();
    else stopWatch = stop;
  }

  function subscribe(): void {
    if (isSubscribed) return;
    isSubscribed = true;
    ctx.bus.on('settings:changed', (settings) => {
      if (!settings.guide.enabled && (phase !== 'idle' || step)) halt(false);
    });
  }

  /** The platform, the switch and the permission, in words. Never asks macOS for anything. */
  async function access(): Promise<ScreenAccess> {
    if (ctx.platform !== 'darwin') throw new GuideStop(SAY.notHere);
    if (!ctx.settings.get().guide.enabled) throw new GuideStop(SAY.off);
    const found = screen();
    if (!found?.isReady()) throw new GuideStop(SAY.helperMissing);
    if (!(await ctx.permissions.status()).accessibility) throw new GuideStop(SAY.needsPermission);
    return found;
  }

  const stopIfAborted = (signal: AbortSignal): void => {
    if (signal.aborted) throw new GuideStop(SAY.stopped);
  };

  /** The app the person is in. From the palette, waits until that app has the focus back. */
  async function frontApp(fromPalette: boolean, signal: AbortSignal): Promise<GuideApp> {
    if (fromPalette) ctx.windows.palette.hide();
    for (let attempt = 0; ; attempt += 1) {
      stopIfAborted(signal);
      const app = await ctx.os.frontmostApp();
      if (app && !(fromPalette && isLeafyApp(app) && attempt < FRONT_APP_TRIES)) return app;
      if (!app && attempt >= FRONT_APP_TRIES) throw new GuideStop(SAY.noWindow);
      await wait(FRONT_APP_WAIT_MS);
    }
  }

  /** Puts the notice on screen and starts watching for input. Throws when either is impossible. */
  async function announce(found: ScreenAccess, tone: 'reading' | 'acting', near: ScreenControl | null, signal: AbortSignal): Promise<void> {
    const isShown = await ctx.windows.guide.show({ kind: 'status', tone, text: tone === 'reading' ? SAY.reading : SAY.acting, near });
    stopIfAborted(signal);
    if (!isShown) throw new GuideStop(SAY.cannotShow);
    await watch(found);
    stopIfAborted(signal);
  }

  async function read(found: ScreenAccess, app: GuideApp, signal: AbortSignal): Promise<ScreenReading> {
    const refusal = readRefusal(app, '');
    if (refusal) throw new GuideStop(refusal);
    // The title is asked for before the controls, so a web vault is never walked through.
    const window = await osExtras(ctx.os)?.frontmostWindow();
    const titleRefusal = window ? readRefusal(window, window.title) : null;
    if (titleRefusal) throw new GuideStop(titleRefusal);
    stopIfAborted(signal);
    const reading = await found.read(app.pid);
    stopIfAborted(signal);
    const late = readRefusal(reading.app, reading.window.title);
    if (late) throw new GuideStop(late);
    return reading;
  }

  /** Words first, on this computer. The AI service only with its own consent, never for private windows. */
  async function choose(goal: string, reading: ScreenReading, seen: ReadonlySet<string>, signal: AbortSignal): Promise<ControlMatch | null> {
    const usable = reading.controls.filter((control) => control.enabled && !seen.has(controlKey(control)));
    const match = matchControl(goal, usable, seen);
    if (match) return match;
    const mayShare = ctx.settings.get().guide.shareWithAi && !isPrivateWindowTitle(reading.window.title) && ctx.llm.isConfigured('answer');
    if (!mayShare || usable.length === 0) return null;
    const choices = usable.slice(0, MAX_CHOICES);
    const prompt = buildChoosePrompt(goal, choices);
    const result = await ctx.llm.complete('answer', {
      system: prompt.system, messages: [{ role: 'user', content: prompt.user }], json: true,
      signal: AbortSignal.any([signal, AbortSignal.timeout(CHOOSE_TIMEOUT_MS)]),
    }).catch((error: unknown) => {
      log().debug('could not ask the AI service', { error: errorMessage(error) });
      return null;
    });
    const index = result ? parseChoice(result.text, choices.length) : null;
    return index === null ? null : { control: choices[index], alike: countAlike(choices[index], usable) };
  }

  /** While the highlight is up: follow the control if it moves, drop the highlight if it changes. */
  async function recheck(found: ScreenAccess): Promise<void> {
    const shown = step;
    const { signal } = run;
    if (!shown || (phase !== 'showing' && phase !== 'confirming')) return;
    const [now, front] = await Promise.all([found.check(refOf(shown)), ctx.os.frontmostApp()]);
    if (signal.aborted || step !== shown) return;
    const isElsewhere = front !== null && front.pid !== shown.app.pid && !isLeafyApp(front);
    if (!now || isElsewhere || !sameTarget(shown.control, now)) {
      halt(true);
      return;
    }
    const { x, y, width, height } = shown.control;
    if (now.x === x && now.y === y && now.width === width && now.height === height) return;
    step = { ...shown, control: now };
    await ctx.windows.guide.show({ kind: 'highlight', text: highlightText(now), target: now });
  }

  async function highlight(found: ScreenAccess, next: Step, signal: AbortSignal): Promise<void> {
    if (!(await ctx.windows.guide.show({ kind: 'highlight', text: highlightText(next.control), target: next.control }))) {
      stopIfAborted(signal);
      throw new GuideStop(SAY.cannotShow);
    }
    stopIfAborted(signal);
    if (expiry) clearTimeout(expiry); // set for the step before this one
    expiry = null;
    step = next;
    setPhase('showing');
    recheckTimer = setInterval(() => {
      recheck(found).catch((error: unknown) => {
        log().debug('recheck failed', { error: errorMessage(error) });
        halt(true);
      });
    }, RECHECK_MS);
    recheckTimer.unref?.();
  }

  /** Runs `job`; whatever goes wrong ends in the idle state with words for the person. */
  async function guarded(options: GuideRunOptions, signal: AbortSignal, job: () => Promise<GuideReply>): Promise<GuideReply> {
    const onCancel = (): void => {
      if (run.signal === signal) halt(false);
    };
    options.signal.addEventListener('abort', onCancel, { once: true });
    let result: GuideReply;
    try {
      result = await job();
    } catch (error) {
      if (!(error instanceof GuideStop)) log().warn('guide failed', { error: errorMessage(error) });
      result = reply(false, error instanceof GuideStop ? error.message : SAY.cannotRead);
      if (run.signal === signal) halt(false);
    } finally {
      options.signal.removeEventListener('abort', onCancel);
    }
    // The palette closed to uncover the window, so its answer would go unseen.
    if (options.fromPalette && phase === 'idle' && !options.signal.aborted) {
      ctx.bus.emit('leafy:cue', { mood: result.ok ? 'success' : 'caring', say: result.text, holdMs: null });
    }
    return result;
  }

  async function point(goal: string | null, options: GuideRunOptions): Promise<GuideReply> {
    subscribe();
    const previous = step;
    halt(true);
    const { signal } = run;
    const wanted = goal ?? previous?.goal ?? null;
    if (wanted === null) return reply(false, SAY.noStep);
    if (options.signal.aborted) return reply(false, SAY.stopped);
    return guarded(options, signal, async () => {
      const found = await access();
      stopIfAborted(signal);
      setPhase('reading');
      const app = await frontApp(options.fromPalette, signal);
      const refusal = readRefusal(app, '');
      if (refusal) throw new GuideStop(refusal);
      await announce(found, 'reading', null, signal);
      const reading = await read(found, app, signal);
      const seen = goal === null && previous ? new Set([...previous.seen, controlKey(previous.control)]) : new Set<string>();
      const match = await choose(wanted, reading, seen, signal);
      stopIfAborted(signal);
      if (!match) throw new GuideStop(goal === null ? SAY.noNextStep : SAY.notFound);
      if (!rectsIntersect(match.control, reading.window)) throw new GuideStop(SAY.outOfView(match.control.label));
      await highlight(found, {
        goal: wanted, app: reading.app, windowTitle: reading.window.title, snapshot: reading.snapshot, control: match.control, seen,
      }, signal);
      return reply(true, pointReply(match, pressRefusal(reading.app, reading.window.title, match.control) === null));
    });
  }

  async function press(target: Step, options: GuideRunOptions): Promise<GuideReply> {
    // Same run as the confirmation: input that stopped it there has already aborted this signal.
    const { signal } = run;
    return guarded(options, signal, async () => {
      const found = await access();
      stopIfAborted(signal);
      if (recheckTimer) clearInterval(recheckTimer);
      recheckTimer = null;
      // The click on Yes itself may not be counted yet. A fresh watch starts before anything is pressed.
      stopWatch?.();
      stopWatch = null;
      setPhase('acting');
      const app = await frontApp(options.fromPalette, signal);
      if (app.pid !== target.app.pid) throw new GuideStop(SAY.otherApp(target.app.name));
      await announce(found, 'acting', target.control, signal);
      const now = await found.check(refOf(target));
      stopIfAborted(signal);
      if (!now) throw new GuideStop(SAY.gone);
      if (!sameTarget(target.control, now)) throw new GuideStop(SAY.changed);
      const window = await osExtras(ctx.os)?.frontmostWindow();
      stopIfAborted(signal);
      const refusal = pressRefusal(app, window?.title ?? target.windowTitle, now);
      if (refusal) throw new GuideStop(refusal);
      const result = await found.press({ snapshot: target.snapshot, ref: target.control.ref, pid: target.app.pid, role: now.role, label: now.label });
      if (result !== 'pressed') throw new GuideStop(SAY.press[result]);
      step = { ...target, control: now };
      halt(true);
      return reply(true, SAY.pressed(now.label));
    });
  }

  function preparePress({ byPerson, fromPalette }: { readonly byPerson: boolean; readonly fromPalette: boolean }): GuidePress | GuideReply {
    subscribe();
    if (ctx.platform !== 'darwin') return reply(false, SAY.notHere);
    if (!ctx.settings.get().guide.enabled) return reply(false, SAY.off);
    const target = step;
    if (!target) return reply(false, SAY.noStep);
    const refusal = pressRefusal(target.app, target.windowTitle, target.control);
    if (refusal) return reply(false, refusal);
    const wasShowing = phase === 'showing';
    if (!wasShowing) halt(true); // nothing half-finished may continue underneath
    const { signal } = run;
    const isRisky = isRiskyControl(target.control);
    const name = `“${target.control.label}”`;
    let isDone = false;
    setPhase('confirming');
    if (!wasShowing) {
      const found = screen();
      const watching = found ? watch(found) : Promise.reject(new Error('no screen access'));
      watching.catch(() => {
        if (run.signal === signal) halt(false);
      });
    }
    return {
      title: `Click ${name}`,
      confirmText: `Click the ${kindOfControl(target.control)} ${name} in ${target.app.name}?${isRisky ? ` ${SAY.riskyNote}` : ''}`,
      // A setting may skip the question only for the person's own words, about a harmless control they can see highlighted.
      mustConfirm: isRisky || !byPerson || !wasShowing,
      signal,
      run: (outer) => {
        isDone = true;
        if (signal.aborted) return Promise.resolve(reply(false, SAY.stopped));
        return press(target, { signal: outer, fromPalette });
      },
      release: () => {
        if (isDone || run.signal !== signal || phase !== 'confirming') return;
        isDone = true;
        if (wasShowing) setPhase('showing');
        else halt(true);
      },
    };
  }

  return {
    stop: () => {
      if (phase !== 'idle' || step) halt(false);
    },
    hasStep: () => step !== null,
    point,
    preparePress,
    dismiss: () => halt(false),
  };
}
