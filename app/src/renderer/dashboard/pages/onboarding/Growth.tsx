import { LeafySprite, type PoseName } from '@rivertide/leafy';
import { STEP_COUNT, STEP_IDS, progressLabel, stepNumber, type StepId } from './steps';

/** Setup progress is Leafy growing: a seed on the first step, in flower on the last. */
const GROWTH: Readonly<Record<StepId, PoseName>> = {
  welcome: 'seed',
  permissions: 'sprouting',
  ai: 'peek-curious',
  try: 'smile',
  leafy: 'happy',
  done: 'bloom',
};

export function Growth({ step }: { readonly step: StepId }) {
  const label = progressLabel(step);
  const now = stepNumber(step);
  return (
    <div className="onb-growth">
      <div
        className="onb-growth__row"
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={STEP_COUNT}
        aria-valuenow={now}
        aria-valuetext={label}
      >
        {STEP_IDS.map((id, index) => (
          <span key={id} className="onb-growth__cell" data-state={index + 1 < now ? 'past' : index + 1 === now ? 'now' : 'next'}>
            {index + 1 === now ? <LeafySprite pose={GROWTH[id]} scale={2} decorative /> : <span className="onb-growth__dot" />}
          </span>
        ))}
      </div>
      <p className="onb-growth__label">{label}</p>
    </div>
  );
}
