import { useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Plus, Printer } from 'lucide-react';
import {
  appointmentText, buildAppointment, keptSections, QUESTIONS_NOTE_TITLE,
  type AppointmentLine, type AppointmentSection, type RivertideNote, type SectionId,
} from '@shared/appointment';
import { formatShortDate } from '../../../../lib/format';
import { errorMessage, invoke } from '../../../../lib/ipc';
import { Button, Card, Field, Select, SkeletonList, TextInput, toast } from '../../../../ui/components';
import { useIpcQuery, useNow } from '../../../hooks/useIpc';
import { PageError } from '../../../shell/Page';
import { useLeftOut } from './useLeftOut';
import './appointment.css';

const PERIODS = [
  { value: '14', label: 'Last 2 weeks' },
  { value: '30', label: 'Last month' },
  { value: '90', label: 'Last 3 months' },
  { value: 'all', label: 'Everything' },
] as const;

const EMPTY: Readonly<Record<SectionId, string>> = {
  questions: 'No questions yet. Add one above, or end a note with a question mark.',
  feeling: 'Nothing saved for this time. Tell Leafy how you’ve been, or choose a longer time.',
  rivertide: 'No health notes in Rivertide for this time.',
  medicines: 'No medicines saved. Add them under Knowledge.',
  background: 'Nothing saved. Add it under Knowledge.',
};

function Line({ line, kept, onToggle }: { readonly line: AppointmentLine; readonly kept: boolean; readonly onToggle: () => void }) {
  return (
    <li>
      <label className="appt-line" data-kept={kept}>
        <input type="checkbox" checked={kept} onChange={onToggle} />
        <span className="appt-line__text">{line.text}</span>
        {line.at ? <span className="appt-line__date">{formatShortDate(line.at)}</span> : null}
      </label>
    </li>
  );
}

function AddQuestion({ onAdd }: { readonly onAdd: (question: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (!question) return setError('Write your question first.');
    setSaving(true);
    try {
      await onAdd(question);
      setText('');
      setError(null);
    } catch (err) {
      setError(`Your question wasn’t saved. ${errorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="appt-add" onSubmit={(event) => void submit(event)} noValidate>
      <Field label="Add a question" error={error}>
        <TextInput value={text} maxLength={300} placeholder="Is the tingling normal?" onChange={(event) => setText(event.target.value)} />
      </Field>
      <Button type="submit" icon={Plus} disabled={saving}>Add</Button>
    </form>
  );
}

/** The paper version, outside the app frame so long pages print in full. */
function PrintSheet({ sections, heading }: { readonly sections: readonly AppointmentSection[]; readonly heading: string }) {
  return createPortal(
    <article className="appt-print" aria-hidden>
      <h1>{heading}</h1>
      {sections.map((section) => (
        <section key={section.id}>
          <h2>{section.title}</h2>
          <ul>
            {section.lines.map((line) => (
              <li key={line.id}>{line.text}{line.at ? <span> ({formatShortDate(line.at)})</span> : null}</li>
            ))}
          </ul>
        </section>
      ))}
      <p>These are the patient’s own notes, kept in Leafy. They have not been checked by a clinician.</p>
    </article>,
    document.body,
  );
}

export function AppointmentPanel() {
  const now = useNow();
  const [period, setPeriod] = useState('30');
  const [rivertide, setRivertide] = useState<readonly RivertideNote[] | null>(null);
  const [reading, setReading] = useState(false);
  const { leftOut, toggle } = useLeftOut();
  const facts = useIpcQuery(() => invoke('knowledge:list', {}), [], ['knowledge']);
  const notes = useIpcQuery(() => invoke('notes:list', {}), [], ['notes']);

  const sections = useMemo(
    () => buildAppointment({ facts: facts.data ?? [], notes: notes.data ?? [], rivertide: rivertide ?? [], days: period === 'all' ? null : Number(period), now }),
    [facts.data, notes.data, rivertide, period, now],
  );
  const kept = useMemo(() => keptSections(sections, leftOut), [sections, leftOut]);
  const heading = `For my appointment, ${formatShortDate(now)}`;
  const error = facts.error ?? notes.error;
  const loading = facts.loading || notes.loading;

  const addQuestion = async (question: string) => {
    const note = (notes.data ?? []).find((candidate) => candidate.title === QUESTIONS_NOTE_TITLE);
    await invoke('notes:upsert', {
      note: { ...(note ? { id: note.id } : {}), title: QUESTIONS_NOTE_TITLE, body: note?.body.trim() ? `${note.body.trimEnd()}\n${question}` : question },
    });
    notes.reload();
  };

  const readRivertide = async () => {
    setReading(true);
    try {
      const found = await invoke('appointment:rivertide', undefined);
      if (!found) toast.info('Rivertide isn’t on this computer.');
      else {
        setRivertide(found);
        if (found.length === 0) toast.info('Rivertide has no health notes yet.');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setReading(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(appointmentText(kept, heading, (iso) => formatShortDate(iso)));
      toast.success('Copied.');
    } catch {
      toast.error('Couldn’t copy. Try Print instead.');
    }
  };

  if (error) return <PageError message={error} onRetry={() => { facts.reload(); notes.reload(); }} />;
  if (loading) return <SkeletonList rows={5} label="Loading your appointment page" />;

  return (
    <div className="appt">
      <Card as="section" className="appt-sheet" aria-labelledby="appt-title">
        <header className="appt-head">
          <div>
            <h2 id="appt-title" className="appt-title">For my appointment</h2>
            <p className="muted">In your own words. Untick anything you’d rather not share.</p>
          </div>
          <div className="appt-actions">
            <Button icon={Copy} onClick={() => void copy()} disabled={kept.length === 0}>Copy</Button>
            <Button variant="accent" icon={Printer} onClick={() => window.print()} disabled={kept.length === 0}>Print</Button>
          </div>
        </header>
        <AddQuestion onAdd={addQuestion} />
        {sections.filter((section) => section.id !== 'rivertide' || rivertide !== null).map((section) => (
          <section key={section.id} className="appt-section" aria-labelledby={`appt-${section.id}`}>
            <div className="appt-section__head">
              <h3 id={`appt-${section.id}`}>{section.title}</h3>
              {section.id === 'feeling' ? (
                <Select aria-label="How far back" value={period} options={PERIODS} onChange={setPeriod} />
              ) : null}
            </div>
            {section.lines.length === 0 ? <p className="muted">{EMPTY[section.id]}</p> : (
              <ul className="appt-lines">
                {section.lines.map((line) => <Line key={line.id} line={line} kept={!leftOut.has(line.id)} onToggle={() => toggle(line.id)} />)}
              </ul>
            )}
          </section>
        ))}
        {rivertide === null ? (
          <div className="appt-rivertide">
            <Button onClick={() => void readRivertide()} disabled={reading}>{reading ? 'Looking…' : 'Add health notes from Rivertide'}</Button>
            <p className="muted">Reads them from this computer. Nothing is sent anywhere.</p>
          </div>
        ) : null}
      </Card>
      <PrintSheet sections={kept} heading={heading} />
    </div>
  );
}
