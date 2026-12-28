/** Shows the product on the first step: rough speech on its way to clear writing, word by word. */
import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { BellIcon, ChatIcon, NoteIcon } from '../../../ui/icons';
import { cx } from '../../../ui/components';

/** `said` words are spoken; `kept` is how a word reads once written. No `kept` means it falls away. */
interface Word {
  readonly said: string;
  readonly kept?: string;
}

interface Example {
  readonly id: 'write' | 'do' | 'ask';
  readonly name: string;
  readonly words: readonly Word[];
  readonly result: string | null;
}

const keep = (said: string, kept = said): Word => ({ said, kept });
const drop = (said: string): Word => ({ said });

const EXAMPLES: readonly Example[] = [
  {
    id: 'write',
    name: 'Write',
    words: [
      drop('um'), drop('so'), keep('can', 'Can'), keep('you'), keep('tell'), keep('doctor', 'Dr.'), keep('patel', 'Patel'), drop('uh'),
      keep("i'm", 'I’m'), keep('really'), keep('tired'), keep('again', 'again,'), keep('and'), keep('ask'), keep('about'),
      drop('tuesday'), drop('no'), drop('wait'), keep('wednesday', 'Wednesday?'),
    ],
    result: null,
  },
  {
    id: 'do',
    name: 'Do',
    words: [keep('remind', 'Remind'), keep('me'), drop('um'), keep('to'), keep('take'), drop('my'), keep('my'), keep('evening'), keep('meds'), keep('at'), drop('like'), keep('nine', 'nine.')],
    result: 'Take evening meds, 9:00 PM',
  },
  {
    id: 'ask',
    name: 'Ask',
    words: [drop('okay'), keep('what', 'What'), keep('does'), drop('um'), drop('new'), drop('tro'), keep('neutropenia'), keep('mean', 'mean?')],
    result: 'A low number of neutrophils, a kind of white blood cell that fights infection.',
  },
];

const SAY_MS = 170;
const REST_MS = 900;
const HOLD_MS = 4200;
const FALL = [18, -24, 34, -12, 26, -30] as const;

const ICONS = { write: NoteIcon, do: BellIcon, ask: ChatIcon } as const;

export function SpeechDemo({ reducedMotion, captions }: { readonly reducedMotion: boolean; readonly captions: Readonly<Record<Example['id'], string>> }) {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);
  const [spoken, setSpoken] = useState(reducedMotion ? 99 : 0);
  const [clean, setClean] = useState(reducedMotion);
  const example = EXAMPLES[index] ?? (EXAMPLES[0] as Example);
  const total = example.words.length;

  useEffect(() => {
    if (reducedMotion) return undefined;
    if (spoken < total) {
      const t = window.setTimeout(() => setSpoken((n) => n + 1), spoken === 0 ? 700 : SAY_MS);
      return () => window.clearTimeout(t);
    }
    if (!clean) {
      const t = window.setTimeout(() => setClean(true), REST_MS);
      return () => window.clearTimeout(t);
    }
    // Runs through the three once, then rests on the last one.
    if (!auto || index >= EXAMPLES.length - 1) return undefined;
    const t = window.setTimeout(() => {
      setIndex((i) => i + 1);
      setSpoken(0);
      setClean(false);
    }, HOLD_MS);
    return () => window.clearTimeout(t);
  }, [auto, clean, index, reducedMotion, spoken, total]);

  const choose = (next: number) => {
    setAuto(false);
    setIndex(next);
    if (reducedMotion) return;
    setSpoken(0);
    setClean(false);
  };

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'} transition={{ type: 'spring', stiffness: 210, damping: 26 }}>
      <div className="demo" data-clean={clean}>
        <p className="demo__who" aria-hidden>{clean ? 'What Leafy writes' : 'What you say'}</p>
        <p className="demo__words" aria-hidden>
          <AnimatePresence mode="popLayout" initial={false}>
            {example.words.slice(0, spoken).map((word, i) => (clean && !word.kept ? null : (
              <motion.span
                key={`${example.id}-${i}`}
                layout="position"
                className={cx('demo__word', !word.kept && 'demo__word--filler')}
                initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: 150, x: FALL[i % FALL.length], rotate: (FALL[(i + 2) % FALL.length] ?? 0) * 1.4, transition: { duration: 0.95, ease: [0.4, 0, 0.8, 0.4], delay: (i % 5) * 0.05 } }}
              >
                {clean ? word.kept : word.said}
              </motion.span>
            )))}
          </AnimatePresence>
        </p>
        <AnimatePresence>
          {clean && example.result ? (
            <motion.p
              key={example.id}
              aria-hidden
              className="demo__result"
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { delay: 0.45 } }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
            >
              {example.id === 'do' ? <BellIcon size={24} /> : <ChatIcon size={24} />}
              {example.result}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
      <div className="demo-tabs">
        {EXAMPLES.map((item, i) => {
          const Icon = ICONS[item.id];
          return (
            <button key={item.id} type="button" className="demo-tab lit" aria-pressed={i === index} onClick={() => choose(i)}>
              <span className="demo-tab__name"><Icon size={24} />{item.name}</span>
              <span className="demo-tab__text">{captions[item.id]}</span>
            </button>
          );
        })}
      </div>
    </MotionConfig>
  );
}
