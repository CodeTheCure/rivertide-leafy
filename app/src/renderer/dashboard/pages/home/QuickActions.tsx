import { useState } from 'react';
import { errorMessage, invoke } from '../../../lib/ipc';
import { navigate } from '../../../lib/router';
import { Button, Dialog, Field, SegmentedControl, TextInput, toast } from '../../../ui/components';
import { NoteIcon, SproutIcon, TimerIcon } from '../../../ui/icons';

const TIMER_CHOICES = ['5', '10', '20', '30'] as const;
type TimerChoice = (typeof TIMER_CHOICES)[number];

function TimerDialog({ open, onClose }: { readonly open: boolean; readonly onClose: () => void }) {
  const [minutes, setMinutes] = useState<TimerChoice>('10');
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setSaving(true);
    setError(null);
    try {
      await invoke('reminders:create', { kind: 'timer', text: label.trim() || 'Timer', inMinutes: Number(minutes) });
      toast.success(`Timer set for ${minutes} minutes.`);
      setLabel('');
      onClose();
    } catch (err) {
      setError(`The timer wasn’t set. ${errorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title="Set a timer"
      description="Leafy will let you know when it’s up."
      actions={
        <>
          <Button variant="quiet" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="accent" loading={saving} onClick={() => void start()}>Start timer</Button>
        </>
      }
    >
      <div className="rt-field">
        <span className="rt-field__label" id="timer-length">How long</span>
        <SegmentedControl
          label="How long"
          block
          value={minutes}
          onChange={setMinutes}
          options={TIMER_CHOICES.map((m) => ({ value: m, label: `${m} min` }))}
        />
      </div>
      <Field label="What it’s for" optional error={error}>
        <TextInput value={label} maxLength={300} placeholder="Tea" onChange={(e) => setLabel(e.target.value)} />
      </Field>
    </Dialog>
  );
}

/** What people do most from Home, after dictation. */
export function QuickActions({ compact }: { readonly compact: boolean }) {
  const [timerOpen, setTimerOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  const talkToLeafy = async () => {
    setStarting(true);
    try {
      await invoke('voice:start', { mode: 'command', source: 'dashboard' });
    } catch (err) {
      toast.error(`Leafy couldn’t start listening. ${errorMessage(err)}`);
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="home-actions">
      <Button icon={SproutIcon} loading={starting} onClick={() => void talkToLeafy()}>Talk to Leafy</Button>
      {compact ? null : (
        <>
          <Button icon={NoteIcon} onClick={() => navigate('/notes/new')}>New note</Button>
          <Button icon={TimerIcon} onClick={() => setTimerOpen(true)}>Set a timer</Button>
        </>
      )}
      <TimerDialog open={timerOpen} onClose={() => setTimerOpen(false)} />
    </div>
  );
}
