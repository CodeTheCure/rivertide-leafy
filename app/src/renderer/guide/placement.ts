/** Where the highlight's caption goes (pure): below the control, above it, or inside a huge one. */
import type { GuideView } from '@shared/types';

export type Highlight = Extract<GuideView, { kind: 'highlight' }>;
export interface Size { readonly width: number; readonly height: number }
export type CaptionSide = 'below' | 'above' | 'inside';
export interface CaptionPlacement { readonly side: CaptionSide; readonly left: number; readonly top: number }

/** Between the ring and the caption. */
export const CAPTION_GAP = 16;
/** Kept free at the edges of the display. */
export const EDGE = 12;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), Math.max(min, max));

export function placeCaption(target: Omit<Highlight, 'kind' | 'seq' | 'text'>, caption: Size, viewport: Size): CaptionPlacement {
  const left = clamp(target.x + target.width / 2 - caption.width / 2, EDGE, viewport.width - caption.width - EDGE);
  const below = target.y + target.height + CAPTION_GAP;
  if (below + caption.height + EDGE <= viewport.height) return { side: 'below', left, top: below };
  const above = target.y - CAPTION_GAP - caption.height;
  if (above >= EDGE) return { side: 'above', left, top: above };
  return { side: 'inside', left, top: viewport.height - caption.height - EDGE };
}
