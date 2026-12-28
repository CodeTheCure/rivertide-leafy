import { useEffect, useRef, useState } from 'react';
import { useAudioLevel } from '../../lib/hooks/useAudioLevel';
import { createPainter } from './gl';
import { LIGHT_FRAGMENT } from './light-shader';
import { LETTER_COLUMNS, LETTER_MARGIN, LETTER_ROWS, letteringCanvas } from './lettering';

export interface LightFieldProps {
  /** Draws the big Leafy lettering, `width` as a share of the canvas and `y` as its middle (0 top, 1 bottom). */
  readonly letters?: { readonly width: number; readonly y: number };
  /** Calm version for behind a panel. */
  readonly quiet?: boolean;
  /** 0 before sunrise, 1 full morning. */
  readonly dawn?: number;
  /** Someone is talking: the light swells with their voice. */
  readonly listening?: boolean;
  readonly reducedMotion?: boolean;
  readonly className?: string;
}

const FPS = 30;
const REVEAL_MS = 1500;

/** Full-bleed leaf light. Decorative. Falls back to a still CSS gradient without WebGL. */
export function LightField({ letters, quiet = false, dawn = 0, listening = false, reducedMotion = false, className }: LightFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [plain, setPlain] = useState(false);
  const dawnRef = useRef(dawn);
  dawnRef.current = dawn;
  const levelRef = useAudioLevel(listening);
  const letterWidth = letters?.width ?? 0;
  const letterY = letters?.y ?? 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const painter = createPainter(canvas, LIGHT_FRAGMENT);
    if (!painter) {
      setPlain(true);
      return undefined;
    }
    const { gl, uniform } = painter;
    const word = letterWidth > 0 ? letteringCanvas() : null;
    if (word) {
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, word);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const cap = letterWidth > 0 ? 2 : 1;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let day = dawnRef.current;
    let voice = 0;
    let raf = 0;
    let last = 0;
    const started = performance.now();

    const resize = () => {
      const dpr = Math.min(cap, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    };
    const paint = (now: number) => {
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      day += (dawnRef.current - day) * (reducedMotion ? 1 : 0.05);
      voice += (Math.min(1, levelRef.current.level) - voice) * 0.22;
      const boxW = canvas.width * letterWidth;
      const boxH = (boxW * (LETTER_ROWS + LETTER_MARGIN * 2)) / (LETTER_COLUMNS + LETTER_MARGIN * 2);
      gl.uniform2f(uniform('uSize'), canvas.width, canvas.height);
      gl.uniform1f(uniform('uTime'), reducedMotion ? 14 : 14 + (now - started) / 1000);
      gl.uniform2f(uniform('uPointer'), pointer.x, pointer.y);
      const t = Math.min(1, (now - started) / REVEAL_MS);
      gl.uniform1f(uniform('uReveal'), reducedMotion ? 1 : 1 - (1 - t) ** 3);
      gl.uniform1f(uniform('uQuiet'), quiet ? 1 : 0);
      gl.uniform1f(uniform('uDawn'), reducedMotion ? day : day + voice * 0.7);
      gl.uniform1f(uniform('uLetters'), word ? 1 : 0);
      gl.uniform4f(uniform('uBox'), (canvas.width - boxW) / 2, canvas.height * (1 - letterY) - boxH / 2, boxW, boxH);
      painter.draw();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { resize(); paint(performance.now()); });
    observer?.observe(canvas);
    resize();
    const onMove = (event: PointerEvent) => {
      pointer.tx = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = 1 - (event.clientY / window.innerHeight) * 2;
    };
    if (!reducedMotion) window.addEventListener('pointermove', onMove, { passive: true });
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < (reducedMotion ? 500 : 1000 / FPS - 2)) return;
      last = now;
      paint(now);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('pointermove', onMove);
      painter.dispose();
    };
  }, [letterWidth, letterY, levelRef, quiet, reducedMotion]);

  if (plain) return <div className={`light-plain ${className ?? ''}`} aria-hidden />;
  return <canvas ref={canvasRef} className={`light-canvas ${className ?? ''}`} aria-hidden />;
}
