import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { invoke } from '../../../lib/ipc';
import { Button, Field, TextInput } from '../../../ui/components';
import { ArrowIcon } from '../../../ui/icons';
import { usePresentation } from '../../app-context';
import { currentOs, formattedDictateShortcut, usesFnKey } from '../../lib/shortcuts';
import { useSettings, useUpdateSettings } from '../../state/settings-store';
import { InlineError, StepFooter, StepHeader, useStepNav } from './step-frame';
import { SpeechDemo } from './SpeechDemo';
import { Stage } from './Stage';
import { useAsyncAction } from './use-async-action';

const NAME_MAX = 80;
const PRIVACY_URL = 'https://codethecure.app/privacy';

export function WelcomeStep() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const { goNext } = useStepNav();
  const { reduceMotion } = usePresentation();
  const [name, setName] = useState(settings.profile.name);
  const save = useAsyncAction();
  const privacy = useAsyncAction();
  const os = currentOs();
  const useFn = usesFnKey(settings.hotkeys, os);
  const dictate = formattedDictateShortcut(settings.hotkeys, os);

  const captions = {
    write: useFn
      ? 'Hold fn and talk. Clear text appears where your cursor is.'
      : dictate
        ? `Press ${dictate} and talk. Clear text appears where your cursor is.`
        : 'Start dictation and talk. Clear text appears where your cursor is.',
    do: 'Leafy can do small things for you, like set a reminder.',
    ask: 'Ask a question out loud and get a short answer.',
  };

  const onContinue = async () => {
    if (save.pending) return;
    const trimmed = name.trim();
    if (trimmed !== settings.profile.name) {
      const saved = await save.run(async () => {
        if (!(await update({ profile: { name: trimmed } }))) throw new Error('The save didn’t go through.');
        return true;
      }, () => 'Leafy couldn’t save your name. Try again in a moment.');
      if (!saved || !save.isMounted()) return;
    }
    goNext();
  };

  const openPrivacy = () => {
    void privacy.run(
      () => invoke('system:openExternal', { url: PRIVACY_URL }),
      (detail) => `Your browser didn’t open. ${detail}`,
    );
  };

  return (
    <>
      <StepHeader lede="Pauses, false starts and lost words are fine. Leafy tidies them up." />

      <Field label="What should Leafy call you?" optional help="Leafy uses it to greet you. You can change it later.">
        <TextInput
          value={name}
          maxLength={NAME_MAX}
          autoComplete="given-name"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) void onContinue();
          }}
        />
      </Field>

      {privacy.error ? <InlineError>{privacy.error}</InlineError> : null}

      <StepFooter
        note={save.error ? (
          <InlineError>{save.error}</InlineError>
        ) : (
          <Button
            variant="quiet"
            size="sm"
            iconEnd={ExternalLink}
            loading={privacy.pending}
            onClick={openPrivacy}
          >
            Privacy & data policy
          </Button>
        )}
        primary={(
          <Button variant="accent" size="lg" iconEnd={ArrowIcon} loading={save.pending} onClick={() => void onContinue()}>
            Get started
          </Button>
        )}
      />
      <Stage label="What Leafy does">
        <SpeechDemo reducedMotion={reduceMotion ?? false} captions={captions} />
      </Stage>
    </>
  );
}
