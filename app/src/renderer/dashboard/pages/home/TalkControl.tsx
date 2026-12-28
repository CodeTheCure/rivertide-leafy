/** The one thing Home is for: a drop of dew you press and talk to. */
import { useState } from 'react';
import type { VoiceSnapshot } from '@shared/types';
import { useAudioLevel } from '../../../lib/hooks/useAudioLevel';
import { errorMessage, invoke } from '../../../lib/ipc';
import { toast } from '../../../ui/components';
import { MicIcon } from '../../../ui/icons';
import { GlassDrop } from '../../../ui/light/GlassDrop';
import { currentOs, formattedDictateShortcut, usesFnKey } from '../../lib/shortcuts';
import { useSettings } from '../../state/settings-store';

const DROP = 148;

export function TalkControl({ voice, reducedMotion }: { readonly voice: VoiceSnapshot | null; readonly reducedMotion: boolean }) {
  const { hotkeys } = useSettings();
  const [pending, setPending] = useState(false);
  const os = currentOs();
  const phase = voice?.phase ?? 'idle';
  const listening = phase === 'listening';
  const resting = phase === 'idle' || phase === 'error';
  const levelRef = useAudioLevel(listening);
  const shortcut = usesFnKey(hotkeys, os) ? 'or hold fn anywhere' : formattedDictateShortcut(hotkeys, os);

  const press = async () => {
    setPending(true);
    try {
      if (listening) await invoke('voice:stop', undefined);
      else await invoke('voice:start', { mode: 'dictate', source: 'dashboard' });
    } catch (err) {
      toast.error(`${listening ? 'Leafy couldn’t stop listening.' : 'Leafy couldn’t start listening.'} ${errorMessage(err)}`);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="talk" data-listening={listening || undefined}>
      <button type="button" className="talk__button" disabled={pending || (!listening && !resting)} aria-describedby="talk-shortcut" onClick={() => void press()}>
        <span className="talk__drop" aria-hidden>
          <GlassDrop
            width={DROP}
            height={DROP}
            dropRadius={DROP / 2 - 4}
            bleed={48}
            state={listening ? 'listening' : resting ? 'ready' : 'busy'}
            levelRef={levelRef}
            reducedMotion={reducedMotion}
          />
          <MicIcon size={60} />
        </span>
        <span className="talk__label">{listening ? 'I’m done talking' : 'Start dictation'}</span>
      </button>
      <span id="talk-shortcut" className="talk__hint">{listening ? 'Leafy is listening' : shortcut}</span>
    </div>
  );
}
