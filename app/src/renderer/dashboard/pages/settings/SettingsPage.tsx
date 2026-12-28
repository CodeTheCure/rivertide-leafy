import type { ComponentType } from 'react';
import { Info, type LucideIcon } from 'lucide-react';
import { KeyboardIcon, LockIcon, MicIcon, SettingsIcon, ShieldIcon, SparkIcon, SproutIcon, type AppIcon } from '../../../ui/icons';
import { navigate } from '../../../lib/router';
import { ICON_STROKE } from '../../../ui/components';
import { useCalm } from '../../app-context';
import { Page, type PageComponentProps } from '../../shell/Page';
import { resolveSection, sectionHref, visibleSections, type SettingsSectionId } from './model/sections';
import { SavedIndicator } from './parts/SavedIndicator';
import { AboutSection } from './sections/AboutSection';
import { AiSection } from './sections/AiSection';
import { GeneralSection } from './sections/GeneralSection';
import { LeafySection } from './sections/LeafySection';
import { PermissionsSection } from './sections/PermissionsSection';
import { PrivacySection } from './sections/PrivacySection';
import { ShortcutsSection } from './sections/ShortcutsSection';
import { VoiceSection } from './sections/VoiceSection';
import './settings.css';
import './settings-sections.css';

const SECTION_VIEWS: Readonly<Record<SettingsSectionId, ComponentType>> = {
  general: GeneralSection,
  voice: VoiceSection,
  shortcuts: ShortcutsSection,
  ai: AiSection,
  leafy: LeafySection,
  'leafy-permissions': PermissionsSection,
  privacy: PrivacySection,
  about: AboutSection,
};

const SECTION_ICONS: Readonly<Record<SettingsSectionId, AppIcon>> = {
  general: SettingsIcon,
  voice: MicIcon,
  shortcuts: KeyboardIcon,
  ai: SparkIcon,
  leafy: SproutIcon,
  'leafy-permissions': ShieldIcon,
  privacy: LockIcon,
  about: Info,
};

function SettingsNav({ active, calm }: { readonly active: SettingsSectionId; readonly calm: boolean }) {
  return (
    <nav className="settings-nav" aria-label="Settings sections">
      <ul className="settings-nav__list">
        {visibleSections(calm, active).map(({ id, label }) => {
          const Icon = SECTION_ICONS[id];
          return (
            <li key={id}>
              <a
                className="settings-nav__link"
                href={sectionHref(id)}
                aria-current={id === active ? 'page' : undefined}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                  event.preventDefault();
                  navigate(`/settings/${id}`);
                }}
              >
                <Icon size={18} strokeWidth={ICON_STROKE} aria-hidden />
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Settings: a sub-nav on the left, one section on the right. Every change saves straight away. */
export function SettingsPage({ route }: PageComponentProps) {
  const calm = useCalm();
  const active = resolveSection(route.section);
  const Section = SECTION_VIEWS[active];
  return (
    <Page title="Settings" pose="coffee" actions={<SavedIndicator />}>
      <div className="settings-layout">
        <SettingsNav active={active} calm={calm} />
        <div className="settings-content">
          <Section key={active} />
        </div>
      </div>
    </Page>
  );
}
