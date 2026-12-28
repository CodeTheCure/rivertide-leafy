/** Where your voice goes for the chosen setup: what leaves this computer, and to whom. */
import { ProviderLogo, type ProviderMark } from '../../../ui/ProviderLogo';
import { MicIcon, NoteIcon } from '../../../ui/icons';
import type { AiChoice } from './ai-presets';

interface Stop {
  readonly mark: ProviderMark | 'whisper';
  readonly name: string;
  readonly job: string;
  readonly local: boolean;
}

function stopsFor(choice: AiChoice): readonly [Stop, Stop] {
  const groqSpeech: Stop = { mark: 'groq', name: 'Groq', job: 'hears the words', local: false };
  if (choice.preset === 'claude') return [groqSpeech, { mark: 'claude', name: 'Claude', job: 'tidies and answers', local: false }];
  if (choice.preset === 'fast') return [groqSpeech, { mark: 'groq', name: 'Groq', job: 'tidies and answers', local: false }];
  const speech: Stop = choice.speech === 'groq' ? groqSpeech : { mark: 'whisper', name: 'whisper', job: 'hears the words', local: true };
  return [speech, { mark: 'ollama', name: 'Ollama', job: 'tidies and answers', local: true }];
}

export function routeSentence(choice: AiChoice): string {
  const [speech, thinking] = stopsFor(choice);
  if (speech.local && thinking.local) return 'Everything stays on this computer.';
  if (thinking.local) return 'Your recording goes to Groq. The rest stays on this computer.';
  if (speech.name === thinking.name) return `Your recording and your words go to ${speech.name}.`;
  return `Your recording goes to ${speech.name}, then the words go to ${thinking.name}.`;
}

export function AiRoute({ choice }: { readonly choice: AiChoice }) {
  const stops = stopsFor(choice);
  return (
    <div className="route" data-preset={choice.preset}>
      <ol className="route__line">
        <li className="route__stop route__stop--mine">
          <span className="route__tile"><MicIcon size={36} /></span>
          <span className="route__name">You talk</span>
        </li>
        {stops.map((stop, i) => (
          <li key={`${stop.name}-${i}`} className="route__stop" data-local={stop.local}>
            <span className="route__tile">
              {stop.mark === 'whisper' ? <span className="route__word">whisper</span> : <ProviderLogo name={stop.mark} size={44} />}
            </span>
            <span className="route__name">{stop.name}<small>{stop.job}</small></span>
          </li>
        ))}
        <li className="route__stop route__stop--mine">
          <span className="route__tile"><NoteIcon size={36} /></span>
          <span className="route__name">It’s written</span>
        </li>
      </ol>
      <p className="route__sentence" aria-live="polite">{routeSentence(choice)}</p>
    </div>
  );
}
