import { useEffect, useRef, useState, type RefObject } from 'react';
import type { AudioLevel } from '@shared/types';
import { createPainter } from '../../../ui/light/gl';
import { cx } from '../../../ui/components';
import { KEY_FRAGMENT } from './key-shader';

const BLEED = 70;
const GAP = 18;
const HEIGHT = 190;
/** How far the cap goes down; matches `travel` in the shader. */
const TRAVEL = 16;

function keyWidth(label: string, count: number): number {
  if (count === 1) return 214;
  return label.length > 2 ? 168 : 132;
}

export interface TalkKeyProps {
  /** Key labels, e.g. ["fn"] or ["Ctrl", "Shift", "D"]. */
  readonly keys: readonly string[];
  readonly pressed: boolean;
  readonly levelRef: RefObject<AudioLevel>;
  readonly reducedMotion: boolean;
  /** Accessible name; the key is a real button. */
  readonly label: string;
  readonly busy?: boolean;
  readonly onClick: () => void;
}

/** The key you hold to talk, large enough to press. It goes down with the real one and glows with your voice. */
export function TalkKey({ keys, pressed, levelRef, reducedMotion, label, busy, onClick }: TalkKeyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ pressed, hover: false });
  const faces = useRef<(HTMLSpanElement | null)[]>([]);
  const [plain, setPlain] = useState(false);
  live.current.pressed = pressed;
  const shown = keys.slice(0, 4);
  const widths = shown.map((key) => keyWidth(key, shown.length));
  const total = widths.reduce((sum, w) => sum + w, 0) + GAP * (shown.length - 1);
  const signature = shown.join('+');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = (total + BLEED * 2) * dpr;
    canvas.height = (HEIGHT + BLEED * 2) * dpr;
    const painter = createPainter(canvas, KEY_FRAGMENT);
    if (!painter) {
      setPlain(true);
      return undefined;
    }
    const { gl, uniform } = painter;
    const boxes: number[] = [];
    let x = -total / 2;
    for (const width of widths) {
      boxes.push(x + width / 2, 0, width / 2, HEIGHT / 2);
      x += width + GAP;
    }
    while (boxes.length < 16) boxes.push(0);
    const pointer = { x: -90, y: 140, on: 0, tx: -90, ty: 140, ton: 0 };
    const onMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const scale = box.width / (total + BLEED * 2) || 1;
      pointer.tx = (event.clientX - box.left - box.width / 2) / scale;
      pointer.ty = -(event.clientY - box.top - box.height / 2) / scale;
      pointer.ton = 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    let press = 0;
    let velocity = 0;
    let hover = 0;
    let level = 0;
    let raf = 0;
    let last = 0;
    const started = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < (reducedMotion ? 120 : 14)) return;
      last = now;
      const goal = live.current.pressed ? 1 : 0;
      if (reducedMotion) press = goal;
      else {
        velocity += (goal - press) * 0.24;
        velocity *= 0.62;
        press += velocity;
      }
      const heard = live.current.pressed ? Math.min(1, levelRef.current?.level ?? 0) : 0;
      level += (heard - level) * (heard > level ? 0.35 : 0.08);
      hover += ((live.current.hover ? 1 : 0) - hover) * 0.2;
      pointer.x += (pointer.tx - pointer.x) * 0.14;
      pointer.y += (pointer.ty - pointer.y) * 0.14;
      pointer.on += (pointer.ton - pointer.on) * 0.08;
      const down = Math.max(-0.1, Math.min(1.08, press));
      gl.uniform2f(uniform('uSize'), canvas.width, canvas.height);
      gl.uniform1f(uniform('uDpr'), dpr);
      gl.uniform1f(uniform('uTime'), reducedMotion ? 3 : (now - started) / 1000);
      gl.uniform3f(uniform('uPointer'), pointer.x, pointer.y, reducedMotion ? 0 : pointer.on);
      gl.uniform4fv(uniform('uKeys'), boxes);
      gl.uniform1i(uniform('uCount'), widths.length);
      gl.uniform1f(uniform('uPress'), down);
      gl.uniform1f(uniform('uLevel'), level);
      gl.uniform1f(uniform('uHover'), hover);
      painter.draw();
      const y = TRAVEL * down - hover * 2 * (1 - down);
      faces.current.forEach((face) => face?.style.setProperty('transform', `translateY(${y.toFixed(2)}px)`));
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      painter.dispose();
    };
    // `signature` stands for the widths, which are rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, total, reducedMotion, levelRef]);

  return (
    <button
      type="button"
      className={cx('talk-key', plain && 'talk-key--plain')}
      style={{ width: total, height: HEIGHT }}
      aria-label={label}
      aria-busy={busy || undefined}
      data-pressed={pressed}
      onClick={busy ? undefined : onClick}
      onPointerEnter={() => { live.current.hover = true; }}
      onPointerLeave={() => { live.current.hover = false; }}
    >
      {plain ? null : (
        <canvas ref={canvasRef} aria-hidden style={{ left: -BLEED, top: -BLEED, width: total + BLEED * 2, height: HEIGHT + BLEED * 2 }} />
      )}
      <span className="talk-key__row" aria-hidden>
        {shown.map((key, index) => (
          <span key={`${key}-${index}`} ref={(node) => { faces.current[index] = node; }} className="talk-key__face" style={{ width: widths[index] }}>
            <span className="talk-key__label">{key}</span>
            {key === 'fn' ? (
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3c3 2.6 4 5.6 4 9s-1 6.4-4 9c-3-2.6-4-5.6-4-9s1-6.4 4-9z" />
              </svg>
            ) : null}
          </span>
        ))}
      </span>
    </button>
  );
}
