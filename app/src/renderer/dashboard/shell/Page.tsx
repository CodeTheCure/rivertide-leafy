import type { ReactNode } from 'react';
import { CircleAlert, RotateCcw } from 'lucide-react';
import { LeafySprite, type PoseName } from '@rivertide/leafy';
import type { Route } from '../../lib/router';
import { Button, ICON_STROKE, cx } from '../../ui/components';
import { usePresentation } from '../app-context';

export const PAGE_TITLE_ID = 'page-title';

/** Props every routed page receives. */
export interface PageComponentProps {
  readonly route: Route;
}

export interface PageProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  /** What Leafy is doing on this page. Leafy stands on the ground line under the title, as on Home. */
  readonly pose?: PoseName;
  /** `split` pages manage their own scrolling panes; `scroll` pages scroll as a whole. */
  readonly layout?: 'scroll' | 'split';
  readonly children: ReactNode;
}

/** Page frame: one h1 (focused on navigation for screen readers), optional actions, then content. */
export function Page({ title, description, actions, pose, layout = 'scroll', children }: PageProps) {
  const { reduceMotion } = usePresentation();
  return (
    <div className={cx('page', layout === 'scroll' ? 'page--scroll' : 'page--split')}>
      <div className="page__inner">
        <header className="page__head">
          <div>
            <h1 id={PAGE_TITLE_ID} className="page__title" tabIndex={-1}>
              {title}
            </h1>
            {description ? <p className="page__description">{description}</p> : null}
          </div>
          {actions ? <div className="page__actions">{actions}</div> : null}
          {pose ? <LeafySprite className="page__leafy" pose={pose} scale={3} decorative reducedMotion={reduceMotion} /> : null}
        </header>
        {children}
      </div>
    </div>
  );
}

/** Inline load error with a retry. */
export function PageError({ message, onRetry }: { readonly message: string; readonly onRetry?: () => void }) {
  return (
    <div className="page-error" role="alert">
      <CircleAlert size={20} strokeWidth={ICON_STROKE} aria-hidden />
      <p>{message}</p>
      {onRetry ? (
        <Button size="sm" icon={RotateCcw} onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
