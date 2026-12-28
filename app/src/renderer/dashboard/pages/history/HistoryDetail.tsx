import { useMemo, useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { CopyIcon, PasteIcon, TrashIcon } from '../../../ui/icons';
import type { HistoryItem } from '@shared/types';
import { formatCount, formatDateTime, formatDuration } from '../../../lib/format';
import { errorMessage, invoke } from '../../../lib/ipc';
import { Button, ICON_STROKE, cx, toast } from '../../../ui/components';
import { ModeBadge } from '../../components/ModeBadge';
import { sideOf, wordDiff, type DiffPart } from '../../lib/diff';

const HEADINGS = {
  dictate: { raw: 'What you said', output: 'What Leafy wrote' },
  ask: { raw: 'What you asked', output: 'The answer' },
  command: { raw: 'What you asked Leafy', output: 'Leafy’s reply' },
} as const;

const STT_NAMES: Readonly<Record<string, string>> = {
  groq: 'Groq', openai: 'OpenAI', custom: 'a custom speech service', local: 'whisper.cpp',
};
const LLM_NAMES: Readonly<Record<string, string>> = {
  anthropic: 'Claude', groq: 'Groq', openai: 'OpenAI', openrouter: 'OpenRouter', ollama: 'Ollama', custom: 'a custom AI service',
};

/** Turns a stored provider value ("custom", "ollama", or "groq · model") into words people can read. */
export function providerLabel(raw: string, names: Readonly<Record<string, string>>): string {
  const [idPart = '', ...rest] = raw.split('·');
  const id = idPart.trim().toLowerCase();
  const model = rest.join('·').trim();
  if (!id) return model || raw.trim();
  let name = names[id];
  if (!name) {
    const idWords = id.replace(/[-_]+/g, ' ');
    name = `${idWords.charAt(0).toUpperCase()}${idWords.slice(1)}`;
  }
  return model && name ? `${name} (${model})` : name || model;
}

/** Short enough to set large, the way a quote is. */
const LARGE_MAX = 220;
const isShort = (text: string) => text.length <= LARGE_MAX;

function DiffText({ parts }: { readonly parts: readonly DiffPart[] }) {
  return (
    <>
      {parts.map((part, i) => {
        if (part.kind === 'removed') return <del key={i} className="diff-removed">{part.text}</del>;
        if (part.kind === 'added') return <ins key={i} className="diff-added">{part.text}</ins>;
        return <span key={i}>{part.text}</span>;
      })}
    </>
  );
}

function Compare({ item }: { readonly item: HistoryItem }) {
  const headings = HEADINGS[item.mode];
  const diff = useMemo(() => (item.mode === 'dictate' && item.output ? wordDiff(item.raw, item.output) : null), [item]);
  return (
    <section aria-label="Comparison">
      <div className="history-compare">
        <div>
          <h3 className="history-heading">{headings.raw}</h3>
          <p className={cx('history-text', item.mode !== 'dictate' && isShort(item.raw) && 'history-text--large')}>{diff ? <DiffText parts={sideOf(diff, 'before')} /> : item.raw || <span className="muted">Nothing was heard.</span>}</p>
        </div>
        <div>
          <h3 className="history-heading">{headings.output}</h3>
          <p className={cx('history-text', 'history-text--written', item.mode === 'dictate' && isShort(item.output) && 'history-text--large')}>{diff ? <DiffText parts={sideOf(diff, 'after')} /> : item.output || <span className="muted">No output.</span>}</p>
        </div>
      </div>
      {diff ? <p className="history-legend" style={{ marginTop: 8 }}>Crossed-out words were tidied away. Underlined words were added.</p> : null}
    </section>
  );
}

function Facts({ item }: { readonly item: HistoryItem }) {
  const rows: [string, string][] = [
    ['Words', formatCount(item.words)],
    ['Speaking time', formatDuration(item.durationMs)],
    ['Speech to text', formatDuration(item.timings.sttMs)],
    ['Writing', formatDuration(item.timings.llmMs)],
    ['Total', formatDuration(item.timings.totalMs)],
  ];
  return (
    <details className="history-more-details">
      <summary>Technical details</summary>
      <dl className="history-facts">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {item.providers.stt || item.providers.llm ? (
        <p className="history-legend" style={{ marginTop: 8 }}>
          {[
            item.providers.stt && `Heard by ${providerLabel(item.providers.stt, STT_NAMES)}`,
            item.providers.llm && `written by ${providerLabel(item.providers.llm, LLM_NAMES)}`,
          ].filter(Boolean).join(', ')}.
        </p>
      ) : null}
    </details>
  );
}

function ActionsTaken({ item }: { readonly item: HistoryItem }) {
  if (item.actions.length === 0) return null;
  return (
    <section aria-labelledby="history-actions">
      <h3 id="history-actions" className="history-heading">What Leafy did</h3>
      <ul className="history-actions-taken">
        {item.actions.map((action, i) => (
          <li key={`${action.tool}-${i}`}>
            {action.ok ? (
              <CircleCheck size={18} strokeWidth={ICON_STROKE} style={{ color: 'var(--accent)' }} aria-label="Done" />
            ) : (
              <CircleX size={18} strokeWidth={ICON_STROKE} style={{ color: 'var(--danger)' }} aria-label="Didn’t work" />
            )}
            {action.title}
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface HistoryDetailProps {
  readonly item: HistoryItem;
  readonly calm: boolean;
  readonly onDelete: (item: HistoryItem) => void;
}

export function HistoryDetail({ item, calm, onDelete }: HistoryDetailProps) {
  const [pasting, setPasting] = useState(false);
  const text = item.output || item.raw;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied.');
    } catch {
      toast.error('Couldn’t copy. Select the text and press ⌘C instead.');
    }
  };

  const repaste = async () => {
    setPasting(true);
    try {
      const { pasted } = await invoke('history:repaste', { id: item.id });
      if (pasted) toast.success('Pasted where your cursor was.');
      else toast.info('It’s on your clipboard. Click where you want it and press ⌘V.');
    } catch (error) {
      toast.error(`Couldn’t paste it. ${errorMessage(error)}`);
    } finally {
      setPasting(false);
    }
  };

  return (
    <article className="history-detail" aria-labelledby="history-detail-title">
      <div>
        <h2 id="history-detail-title" className="visually-hidden">Details for {formatDateTime(item.createdAt)}</h2>
        <div className="history-detail__head">
          <ModeBadge mode={item.mode} />
          <span>{formatDateTime(item.createdAt)}</span>
          {item.app ? <span>in {item.app.name}</span> : null}
        </div>
      </div>
      {item.error ? <p className="history-error" role="note">{item.error}</p> : null}
      <Compare item={item} />
      <div className="history-detail__actions">
        <Button icon={CopyIcon} onClick={() => void copy()} disabled={!text}>Copy</Button>
        <Button icon={PasteIcon} loading={pasting} onClick={() => void repaste()} disabled={!text}>Paste again</Button>
        <Button icon={TrashIcon} variant="danger" onClick={() => onDelete(item)}>Delete</Button>
      </div>
      {calm ? null : (
        <>
          <ActionsTaken item={item} />
          <Facts item={item} />
        </>
      )}
    </article>
  );
}
