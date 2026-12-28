import { useEffect, useRef, useState, type RefObject } from 'react';
import type { AudioLevel } from '@shared/types';
import { createPainter } from './gl';
import { GLASS_FRAGMENT } from './glass-shader';

export type GlassState = 'ready' | 'listening' | 'busy';

export interface GlassDropProps {
  /** Size of the whole piece in CSS px; the canvas adds `bleed` on every side for the glow. */
  readonly width: number;
  readonly height: number;
  readonly dropRadius: number;
  /** Draw the bar the drop rests in. Without it only the drop is drawn. */
  readonly bar?: boolean;
  readonly state: GlassState;
  readonly levelRef?: RefObject<AudioLevel>;
  readonly active?: boolean;
  readonly reducedMotion?: boolean;
  readonly bleed?: number;
}

const STATE_VALUE: Readonly<Record<GlassState, number>> = { ready: 0, listening: 1, busy: 2 };
const FRAME_MS = 1000 / 60;

/**
 * A drop of dew, lit by a window. It leans toward the pointer and ripples with the voice level.
 * Decorative: the control on top carries the name and state in words.
 */
export function GlassDrop({ width, height, dropRadius, bar = false, state, levelRef, active = true, reducedMotion = false, bleed = 22 }: GlassDropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  const [plain, setPlain] = useState(false);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return undefined;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round((width + bleed * 2) * dpr);
    canvas.height = Math.round((height + bleed * 2) * dpr);
    const painter = createPainter(canvas, GLASS_FRAGMENT);
    if (!painter) {
      setPlain(true);
      return undefined;
    }
    const { gl, uniform } = painter;
    const pointer = { x: 0, y: 0, near: 0, tx: 0, ty: 0, tnear: 0 };
    const onMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.tx = event.clientX - (box.left + box.width / 2);
      pointer.ty = -(event.clientY - (box.top + box.height / 2));
      pointer.tnear = Math.max(0, 1 - Math.hypot(pointer.tx / width, pointer.ty / height) / 1.6);
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    let level = 0;
    let mode = STATE_VALUE[stateRef.current];
    let raf = 0;
    let last = 0;
    const started = performance.now();
    const paint = (now: number) => {
      const target = stateRef.current === 'listening' ? Math.min(1, levelRef?.current?.level ?? 0) : 0;
      // Quick to rise, slow to settle: raw loudness twitches.
      level += (target - level) * (target > level ? 0.35 : 0.08);
      mode += (STATE_VALUE[stateRef.current] - mode) * 0.14;
      pointer.x += (pointer.tx - pointer.x) * 0.16;
      pointer.y += (pointer.ty - pointer.y) * 0.16;
      pointer.near += (pointer.tnear - pointer.near) * 0.12;
      gl.uniform2f(uniform('uSize'), canvas.width, canvas.height);
      gl.uniform1f(uniform('uDpr'), dpr);
      gl.uniform2f(uniform('uBar'), bar ? width / 2 : 0, bar ? height / 2 : 0);
      gl.uniform1f(uniform('uRadius'), dropRadius);
      gl.uniform1f(uniform('uTime'), reducedMotion ? 2 : (now - started) / 1000);
      gl.uniform1f(uniform('uLevel'), level);
      gl.uniform1f(uniform('uMode'), reducedMotion ? STATE_VALUE[stateRef.current] : mode);
      gl.uniform3f(uniform('uPointer'), pointer.x, pointer.y, reducedMotion ? 0 : pointer.near);
      gl.uniform1f(uniform('uPaper'), document.documentElement.dataset.theme === 'light' ? 1 : 0);
      painter.draw();
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < (reducedMotion ? 250 : FRAME_MS - 2)) return;
      last = now;
      paint(now);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      painter.dispose();
    };
  }, [width, height, dropRadius, bar, active, reducedMotion, bleed, levelRef]);

  if (plain) return <span className={bar ? 'glass-plain glass-plain--bar' : 'glass-plain'} data-state={state} aria-hidden />;
  return (
    <canvas
      ref={canvasRef}
      className="glass-canvas"
      aria-hidden
      style={{ left: -bleed, top: -bleed, width: width + bleed * 2, height: height + bleed * 2 }}
    />
  );
}
