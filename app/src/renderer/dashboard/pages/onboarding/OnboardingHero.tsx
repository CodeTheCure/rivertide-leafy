/** The opening: Leafy's name in dew, with morning light coming through the leaves behind it. */
import { useEffect } from 'react';
import { LeafySprite } from '@rivertide/leafy';
import { LightField } from '../../../ui/light/LightField';
import { usePresentation } from '../../app-context';
import { PressKey } from './PressKey';

const LETTERS = { width: 0.92, y: 0.45 } as const;

export function OnboardingHero({ onEnter }: { readonly onEnter: () => void }) {
  const { reduceMotion } = usePresentation();

  // The key on screen is the key on the keyboard.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) onEnter();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEnter]);

  return (
    <main className="onb-hero">
      <LightField className="onb-hero__light" letters={LETTERS} dawn={0.55} reducedMotion={reduceMotion} />
      <div className="onb-hero__leafy" aria-hidden>
        <LeafySprite pose="wave-hi" scale={5} decorative reducedMotion={reduceMotion} />
      </div>
      <h1 className="visually-hidden">Meet Leafy</h1>
      <div className="onb-hero__foot">
        <p className="onb-hero__line">
          You talk. Leafy writes it down, reminds you and remembers.
          <span> Made for people living with cancer.</span>
        </p>
        <PressKey onClick={onEnter}>
          Enter
        </PressKey>
      </div>
    </main>
  );
}
