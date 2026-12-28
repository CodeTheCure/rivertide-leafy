import { navigate } from '../../../lib/router';
import { PAGE_TITLE_ID } from '../../shell/Page';
import { Button } from '../../../ui/components';
import { currentOs, formattedDictateShortcut, usesFnKey } from '../../lib/shortcuts';
import { useSettings, useUpdateSettings } from '../../state/settings-store';
import { InlineError, StepFooter, StepHeader } from './step-frame';
import { LeafySprite } from '@rivertide/leafy';
import { ArrowIcon } from '../../../ui/icons';
import { Stage } from './Stage';
import { useAsyncAction } from './use-async-action';

const FIRST_WORDS = [
  'Remind me to drink some water at three',
  'Make a note: ask about the rash on Monday',
  'What did I say about my appointment?',
] as const;

const PLANTED = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

export function DoneStep() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const os = currentOs();
  const useFn = usesFnKey(settings.hotkeys, os);
  const dictate = formattedDictateShortcut(settings.hotkeys, os);
  const finish = useAsyncAction();

  const open = async () => {
    const done = await finish.run(async () => {
      if (!(await update({ onboarded: true, onboardingStep: null }))) throw new Error('The save didn’t go through.');
      return true;
    }, () => 'Leafy couldn’t finish setup. Try again in a moment.');
    if (!done || !finish.isMounted()) return;
    navigate('/');
    // The shell skips focus on its first render; land keyboard users on the new page's title.
    requestAnimationFrame(() => document.getElementById(PAGE_TITLE_ID)?.focus({ preventScroll: true }));
  };

  return (
    <>
      <StepHeader
        lede={
          useFn
            ? "Hold fn whenever you want to write. Leafy is in the corner if you need a hand."
            : dictate
              ? `Press ${dictate} whenever you want to write. Leafy is in the corner if you need a hand.`
              : "Use your dictation shortcut whenever you want to write. Leafy is in the corner if you need a hand."
        }
      />
      <div className="onb-first">
        <h2 className="onb-section-title">Good first things to say</h2>
        <ul>
          {FIRST_WORDS.map((line) => <li key={line}>“{line}”</li>)}
        </ul>
      </div>
      <StepFooter
        note={finish.error ? <InlineError>{finish.error}</InlineError> : null}
        primary={(
          <Button variant="accent" size="lg" iconEnd={ArrowIcon} loading={finish.pending} onClick={() => void open()}>
            Open Leafy
          </Button>
        )}
      />
      <Stage>
        <div className="onb-bloom">
          <LeafySprite pose="bloom" scale={12} label="Leafy in flower" />
          <span className="onb-scene__shadow" />
          <p>Planted {PLANTED.format(new Date())}</p>
        </div>
      </Stage>
    </>
  );
}
