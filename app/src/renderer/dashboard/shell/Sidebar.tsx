import { navigate, type Route } from '../../lib/router';
import { Kbd, Keys } from '../../ui/components';
import { currentOs } from '../lib/shortcuts';
import { usePresentation } from '../app-context';
import leafyMark from '../../assets/leafy-mark.svg';
import { visibleNav } from './nav';

export interface SidebarProps {
  readonly route: Route;
  readonly useFn: boolean;
  readonly dictateShortcut?: string;
}

export function Sidebar({ route, useFn, dictateShortcut }: SidebarProps) {
  const os = currentOs();
  const { calm } = usePresentation();
  return (
    <aside className="sidebar">
      <div className="sidebar__drag drag-region" />
      <div className="sidebar__brand">
        <img src={leafyMark} alt="" className="sidebar__logo" />
        <div className="sidebar__brand-text">
          <span className="sidebar__name">Leafy</span>
        </div>
      </div>
      <nav aria-label="Main">
        <ul className="sidebar__nav">
          {visibleNav(calm).map(({ name, label, path, icon: Icon }) => (
            <li key={name} className={name === 'settings' ? 'sidebar__last' : undefined}>
              <a
                className="nav-link lit"
                href={`#${path}`}
                title={label}
                aria-current={route.name === name ? 'page' : undefined}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                  event.preventDefault();
                  navigate(path);
                }}
              >
                <Icon size={24} />
                <span className="nav-link__label">{label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <p className="sidebar__hint">
        {useFn ? (
          <>
            Hold <Kbd>fn</Kbd> to talk
          </>
        ) : dictateShortcut?.trim() ? (
          <>
            Press <Keys keys={dictateShortcut} platform={os} /> to talk
          </>
        ) : (
          'Use your dictation shortcut to talk'
        )}
      </p>
    </aside>
  );
}
