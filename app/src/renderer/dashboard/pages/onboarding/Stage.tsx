/**
 * The lit half of the setup window. The light stays put while steps change; each step puts its own
 * scene on it with <Stage>. It brightens step by step, from before sunrise to full morning.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const StageContext = createContext<HTMLElement | null>(null);

export const StageProvider = StageContext.Provider;

export function Stage({ children, label }: { readonly children: ReactNode; readonly label?: string }) {
  const node = useContext(StageContext);
  if (!node) return null;
  return createPortal(
    <div className="onb-scene" role={label ? 'group' : undefined} aria-label={label}>{children}</div>,
    node,
  );
}
