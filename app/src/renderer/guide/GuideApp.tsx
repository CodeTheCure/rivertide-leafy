import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Hand, Eye, MessageCircle, type LucideIcon } from 'lucide-react';
import type { GuideView } from '@shared/types';
import { fireAndForget, reportError, safeInvoke, safeOn } from '../lib/hooks/bridge';
import { useApplyAppearance } from '../lib/hooks/useApplyAppearance';
import { useReducedMotion } from '../lib/hooks/useReducedMotion';
import { useSettings } from '../lib/hooks/useSettings';
import { placeCaption, type CaptionPlacement, type Highlight } from './placement';

const HIDDEN: GuideView = { kind: 'hidden', seq: 0 };
const TONE_ICONS: Readonly<Record<Extract<GuideView, { kind: 'status' }>['tone'], LucideIcon>> = {
  reading: Eye, acting: Hand, notice: MessageCircle,
};

/** The newest view from main. Events and the first answer can arrive in either order. */
function useGuideView(): GuideView {
  const [view, setView] = useState<GuideView>(HIDDEN);
  useEffect(() => {
    const accept = (next: GuideView) => setView((current) => (next.seq >= current.seq ? next : current));
    const off = safeOn('guide:changed', accept);
    safeInvoke('guide:view', undefined).then(accept, (error: unknown) => reportError('guide:view', error));
    return off;
  }, []);
  return view;
}

/** Tells main once this view has really been drawn. Leafy waits for it before reading anything. */
function useReportPainted(view: GuideView): void {
  useEffect(() => {
    if (view.kind === 'hidden') return undefined;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => fireAndForget('guide:painted', { seq: view.seq }));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [view]);
}

function HighlightScene({ view }: { readonly view: Highlight }) {
  const caption = useRef<HTMLParagraphElement>(null);
  const [placement, setPlacement] = useState<CaptionPlacement | null>(null);
  useLayoutEffect(() => {
    const element = caption.current;
    if (!element) return;
    const size = { width: element.offsetWidth, height: element.offsetHeight };
    setPlacement(placeCaption(view, size, { width: window.innerWidth, height: window.innerHeight }));
  }, [view]);
  const { x, y, width, height } = view;
  return (
    <>
      <div className="gd-ring" style={{ left: x, top: y, width, height }} />
      <p
        ref={caption}
        className="gd-pill gd-caption"
        data-side={placement?.side}
        style={{ left: placement?.left ?? 0, top: placement?.top ?? 0, visibility: placement ? 'visible' : 'hidden' }}
      >
        <span>{view.text}</span>
        <span className="gd-hint">Esc hides this</span>
      </p>
    </>
  );
}

/** Draws what main says and nothing else. The window is click-through, so there is nothing to press. */
export function GuideApp() {
  const settings = useSettings();
  useApplyAppearance(settings);
  const reducedMotion = useReducedMotion(settings?.appearance.reduceMotion);
  const view = useGuideView();
  useReportPainted(view);
  const Icon = view.kind === 'status' ? TONE_ICONS[view.tone] : null;
  return (
    <main className="gd-stage" data-motion={reducedMotion ? 'reduced' : 'full'} role="status">
      {view.kind === 'status' && Icon ? (
        <p className="gd-pill gd-status" data-tone={view.tone}>
          <Icon size={18} aria-hidden />
          <span>{view.text}</span>
        </p>
      ) : null}
      {view.kind === 'highlight' ? <HighlightScene view={view} /> : null}
    </main>
  );
}
