import { useEffect, useRef, useState, type RefObject } from 'react';
import { Square } from 'lucide-react';
import type { VoiceSnapshot } from '@shared/types';
import { invoke, isElectron } from '../../../lib/ipc';
import { useAudioLevel } from '../../../lib/hooks/useAudioLevel';
import { acceleratorToKeys } from '../../../lib/format';
import { Button, Field, TextArea } from '../../../ui/components';
import { ArrowIcon, CheckIcon, MicIcon } from '../../../ui/icons';
import { usePresentation } from '../../app-context';
import { useIpcEvent } from '../../hooks/useIpc';
import { moodForPhase, phaseLabel, useVoiceSnapshot } from '../../hooks/useVoice';
import { currentOs, formattedDictateShortcut, usesFnKey } from '../../lib/shortcuts';
import { useSettings } from '../../state/settings-store';
import { InlineError, StepFooter, StepHeader, useStepNav } from './step-frame';
import { Stage } from './Stage';
import { StepLeafy } from './StepLeafy';
import { TalkKey } from './TalkKey';
import { useAsyncAction } from './use-async-action';

/**
 * Practice dictation. Real pastes land in the focused box; the browser mock pastes nothing, so
 * outside Electron a finished dictation is copied into the empty box to stand in for the paste.
 */
function shouldSimulatePaste(snapshot: VoiceSnapshot, text: string): boolean {
  return !isElectron() && snapshot.phase === 'done' && snapshot.mode === 'dictate' && snapshot.output.length > 0 && text.trim() === '';
}

/** Something real to say, so nobody has to think of a sentence. */
const PROMPTS = ['I slept well, and the tea is still warm.', 'I’d like to go for a short walk after lunch.', 'Thank you for driving me on Tuesday.'] as const;

function statusWords(snapshot: VoiceSnapshot | null): string {
  if (snapshot?.phase === 'error' && snapshot.error) return snapshot.error.message;
  return phaseLabel(snapshot?.phase);
}

/** Cancels a practice session that is still listening when the person leaves this step. */
function useCancelOnLeave(listeningHere: RefObject<boolean>): void {
  useEffect(() => () => {
    // The step is gone, so there is no one to tell; a still-running session ends itself at max duration.
    if (listeningHere.current) void invoke('voice:cancel', undefined).catch(() => undefined);
  }, [listeningHere]);
}

export function TryStep() {
  const { goNext } = useStepNav();
  const { reduceMotion } = usePresentation();
  const settings = useSettings();
  const os = currentOs();
  const useFn = usesFnKey(settings.hotkeys, os);
  const dictate = formattedDictateShortcut(settings.hotkeys, os);
  const snapshot = useVoiceSnapshot();
  const [text, setText] = useState('');
  const [sawSession, setSawSession] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const listeningHere = useRef(false);
  const start = useAsyncAction();
  const stop = useAsyncAction();
  useCancelOnLeave(listeningHere);

  useIpcEvent('voice:snapshot', (next) => {
    if (next.phase === 'done' && next.mode === 'dictate' && next.output.length > 0) setSawSession(true);
    if (next.phase !== 'listening') listeningHere.current = false;
    if (shouldSimulatePaste(next, text)) setText(next.output);
  });

  const practice = async () => {
    area.current?.focus();
    const started = await start.run(
      () => invoke('voice:start', { mode: 'dictate', source: 'dashboard' }),
      (detail) => `Leafy couldn’t start listening. ${detail}`,
    );
    if (started?.phase !== 'listening') return;
    if (start.isMounted()) listeningHere.current = true;
    // The person left the step while the start was in flight: don't leave the mic open.
    else void invoke('voice:cancel', undefined).catch(() => undefined);
  };

  const finish = () => {
    area.current?.focus();
    void stop.run(() => invoke('voice:stop', undefined), (detail) => `Leafy couldn’t stop listening. ${detail}`);
  };

  const succeeded = sawSession && text.trim().length > 0;
  const [prompt, setPrompt] = useState(0);
  const heardAnywhere = snapshot?.phase === 'listening';
  const levelRef = useAudioLevel(heardAnywhere);
  const keyLabels = useFn ? ['fn'] : dictate ? acceleratorToKeys(settings.hotkeys.dictate, os) : [];
  const listening = snapshot?.phase === 'listening' && snapshot.source === 'dashboard';
  const error = start.error ?? stop.error;

  return (
    <>
      <StepHeader
        lede={
          useFn
            ? "Click in the box below, then hold fn and say something. Let go when you’re done."
            : dictate
              ? `Click in the box below, then press ${dictate} and say something. Press it again when you’re done.`
              : "Click in the box below, then use the button below and say something."
        }
      />
      <div className="onb-prompt">
        <p>Not sure what to say? Try <q key={prompt}>{PROMPTS[prompt]}</q></p>
        <button type="button" className="onb-prompt__next" onClick={() => setPrompt((n) => (n + 1) % PROMPTS.length)}>Show another</button>
      </div>
      <Field label="Practice here">
        <TextArea className="onb-note" ref={area} rows={4} value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
      <div className="onb-try">
        {listening ? (
          <Button variant="ghost" icon={Square} loading={stop.pending} onClick={finish}>
            I’m done talking
          </Button>
        ) : (
          <Button variant="ghost" icon={MicIcon} loading={start.pending} onClick={() => void practice()}>
            {useFn ? 'Practice without fn' : 'Practice with mic'}
          </Button>
        )}
        <p className="onb-try__status" role="status">
          <span className="onb-try__status-label">Status:</span> {statusWords(snapshot)}
        </p>
      </div>
      {error ? <InlineError>{error}</InlineError> : null}
      <p className="onb-try__success" role="status">
        {succeeded ? (
          <>
            <CheckIcon size={18} />
            That worked. Leafy wrote down what you said.
          </>
        ) : null}
      </p>
      <StepFooter
        primary={(
          <Button variant="accent" size="lg" iconEnd={ArrowIcon} onClick={goNext}>
            {succeeded ? 'Continue' : 'Skip for now'}
          </Button>
        )}
      />
      <Stage label="Your talk key">
        <div className="onb-talk" data-phase={snapshot?.phase ?? 'idle'}>
          <StepLeafy mood={succeeded ? 'success' : moodForPhase(snapshot?.phase)} label="Leafy" scale={6} />
          <TalkKey
            keys={keyLabels.length > 0 ? keyLabels : ['Talk']}
            pressed={heardAnywhere}
            levelRef={levelRef}
            reducedMotion={reduceMotion ?? false}
            busy={start.pending || stop.pending}
            label={listening ? 'Let go of the talk key' : 'Press the talk key'}
            onClick={() => (listening ? finish() : void practice())}
          />
          <p className="onb-talk__words" aria-hidden>
            {heardAnywhere ? 'I’m listening' : succeeded ? 'Got it' : useFn ? 'Hold it on your keyboard, or press it here' : 'Press it on your keyboard, or here'}
          </p>
        </div>
      </Stage>
    </>
  );
}
