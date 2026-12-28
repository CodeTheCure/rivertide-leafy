import { useCallback, useEffect, useState } from 'react';
import { Eraser } from 'lucide-react';
import type { Settings } from '@shared/settings';
import type { TrailStatus } from '@shared/types';
import { errorMessage, invoke } from '../../../../lib/ipc';
import { reportError } from '../../../../lib/hooks/bridge';
import { Button, Field, Select, Toggle, toast } from '../../../../ui/components';
import { useSettings, useUpdateSettings } from '../../../state/settings-store';
import { formatExclusions, parseExclusions, trailRetentionOptions, validateExclusions } from '../model/settings-model';
import { currentPlatform } from '../parts/external';
import { SettingGroup, SettingNote } from '../parts/layout';
import { TextSetting } from '../parts/TextSetting';

const REFRESH_MS = 5000;

/** What is kept right now, refreshed while the section is open and the feature is on. */
function useTrailStatus(trail: Settings['trail']) {
  const [status, setStatus] = useState<TrailStatus | null>(null);
  const refresh = useCallback(() => {
    invoke('trail:status', undefined).then(setStatus, (error: unknown) => reportError('trail:status', error));
  }, []);
  useEffect(() => {
    if (!trail.enabled) return undefined;
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [trail, refresh]);
  return { status, setStatus };
}

function KeptList({ status }: { readonly status: TrailStatus }) {
  const summary = status.total === 0 ? 'Nothing is kept right now' : `See what’s kept right now (${status.total})`;
  if (status.total === 0) return <SettingNote>{summary}.</SettingNote>;
  return (
    <details className="settings-kept">
      <summary>{summary}</summary>
      <ul className="settings-kept__list">
        {status.entries.map((entry) => (
          <li key={`${entry.at}-${entry.text}`}>
            <time className="tabular" dateTime={entry.at}>
              {new Date(entry.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
            </time>
            <span>{entry.text}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** "Where was I?": the opt-in, exactly what is kept, and every way to limit or clear it. */
export function TrailSettings() {
  const { trail } = useSettings();
  const update = useUpdateSettings();
  const { status, setStatus } = useTrailStatus(trail);
  const [clearing, setClearing] = useState(false);
  const isMac = currentPlatform() === 'darwin';

  const forget = async () => {
    setClearing(true);
    try {
      setStatus(await invoke('trail:forget', undefined));
      toast.success('Cleared. Nothing from before is kept.');
    } catch (error) {
      toast.error(`Leafy couldn’t clear that. ${errorMessage(error)}`);
    } finally {
      setClearing(false);
    }
  };

  return (
    <SettingGroup title="Where was I?" description="Ask Leafy “where was I?” and it tells you what you had open, and offers to open it again.">
      <Toggle
        label="Keep track of where I am"
        description={isMac
          ? 'Leafy notes the app and window title in front of you, and what you did with Leafy: that you dictated (not the words), note titles, reminders and commands. Window titles need Accessibility permission.'
          : 'Leafy notes what you did with it: that you dictated (not the words), note titles, reminders and commands. On this computer it can’t see your windows yet.'}
        checked={trail.enabled}
        onChange={(enabled) => void update({ trail: { enabled } })}
      />
      <SettingNote>
        It is only held in this computer’s memory, and it is gone when Leafy quits or you turn this off. Leafy never notes what
        you type, what you copy, or pictures of your screen.
      </SettingNote>
      {trail.enabled ? (
        <>
          <Toggle
            label="Pause for now"
            description="Leafy stops adding to it. What’s already there stays until it’s too old."
            checked={trail.paused}
            onChange={(paused) => void update({ trail: { paused } })}
          />
          <Field label="Keep it for" help="Anything older is cleared automatically.">
            <Select
              options={trailRetentionOptions(trail.retentionHours)}
              value={String(trail.retentionHours)}
              onChange={(hours) => void update({ trail: { retentionHours: Number(hours) } })}
            />
          </Field>
          <TextSetting
            label="Leave these out"
            help="Apps or words in a window title, separated by commas. Password managers and private browsing windows are left out already, but some private windows, like Safari’s, can’t always be recognised."
            placeholder="Messages, bank"
            optional
            value={formatExclusions(trail.excluded)}
            validate={validateExclusions}
            onSave={(value) => void update({ trail: { excluded: [...parseExclusions(value)] } })}
          />
          <Toggle
            label="Let my AI service word the answer"
            description="When you ask, sends what’s kept here to the AI service you chose: app names, window titles, note titles, reminders and commands. They can include health details. When this is off, Leafy writes the answer on this computer."
            checked={trail.shareWithAi}
            onChange={(shareWithAi) => void update({ trail: { shareWithAi } })}
          />
          {status ? <KeptList status={status} /> : null}
          <div className="settings-actions">
            <Button icon={Eraser} loading={clearing} onClick={() => void forget()}>
              Forget all of this now
            </Button>
          </div>
        </>
      ) : null}
    </SettingGroup>
  );
}
