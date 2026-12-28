import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** The Return key, as a button. */
export function PressKey({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { readonly children: ReactNode }) {
  return (
    <button type="button" className="onb-return lit no-drag" {...rest}>
      <span className="onb-return__face">
        <span className="onb-return__label">{children}</span>
        <svg className="onb-return__glyph" width="30" height="24" viewBox="0 0 15 12" shapeRendering="crispEdges" fill="currentColor" aria-hidden>
          <path d="M12 1h2v7H4v2H3V9H2V8H1V7h1V6h1V5h1v1h8z" />
        </svg>
      </span>
    </button>
  );
}
