import { useState } from 'react';
import { ArrowRight, ExternalLink, MessageCircleQuestionMark, Mic, Sprout, type LucideIcon } from 'lucide-react';
import { invoke } from '../../../lib/ipc';
import { Button, Field, ICON_STROKE, TextInput } from '../../../ui/components';
import { currentOs, formattedDictateShortcut, usesFnKey } from '../../lib/shortcuts';
import { useSettings, useUpdateSettings } from '../../state/settings-store';
import { InlineError, StepFooter, StepHeader, useStepNav } from './step-frame';
import { StepLeafy } from './StepLeafy';
import { useAsyncAction } from './use-async-action';

const NAME_MAX = 80;
const PRIVACY_URL = 'https://codethecure.org/privacy/';

interface Point {
  readonly icon: LucideIcon;
  readonly text: string;
}

export function WelcomeStep() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const { goNext } = useStepNav();
  const [name, setName] = useState(settings.profile.name);
  const save = useAsyncAction();
  const privacy = useAsyncAction();
  const os = currentOs();
  const useFn = usesFnKey(settings.hotkeys, os);
  const dictate = formattedDictateShortcut(settings.hotkeys, os);

  const points: readonly Point[] = [
    {
      icon: Mic,
      text: useFn
        ? 'Hold fn and talk. Clear text appears where your cursor is.'
        : dictate
          ? `Press ${dictate} and talk. Clear text appears where your cursor is.`
          : 'Start dictation and talk. Clear text appears where your cursor is.',
    },
    { icon: MessageCircleQuestionMark, text: 'Ask a question out loud and get a short answer.' },
    { icon: Sprout, text: 'Leafy can do small things for you, like set a reminder.' },
  ];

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
      <StepHeader leading={<StepLeafy mood="greeting" label="Leafy waving hello" />} />

      <ul className="onb-points">
        {points.map(({ icon: Icon, text }) => (
          <li key={text} className="onb-points__item">
            <span className="onb-chip" aria-hidden>
              <Icon size={18} strokeWidth={ICON_STROKE} />
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ul>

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
          <Button variant="accent" size="lg" iconEnd={ArrowRight} loading={save.pending} onClick={() => void onContinue()}>
            Get started
          </Button>
        )}
      />
    </>
  );
}
