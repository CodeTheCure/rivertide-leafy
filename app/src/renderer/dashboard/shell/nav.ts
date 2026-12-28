import { BellIcon, ChatIcon, DocumentsIcon, HistoryIcon, InsightsIcon, KnowledgeIcon, SettingsIcon, TodayIcon, type AppIcon } from '../../ui/icons';
import type { RouteName } from '../../lib/router';

export interface NavItem {
  readonly name: RouteName;
  readonly label: string;
  readonly path: string;
  readonly icon: AppIcon;
  /** Still shown when calm mode trims the sidebar. */
  readonly essential: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { name: 'home', label: 'Today', path: '/', icon: TodayIcon, essential: true },
  { name: 'history', label: 'History', path: '/history', icon: HistoryIcon, essential: true },
  { name: 'chat', label: 'Chat', path: '/chat', icon: ChatIcon, essential: true },
  { name: 'knowledge', label: 'Knowledge', path: '/knowledge', icon: KnowledgeIcon, essential: false },
  { name: 'documents', label: 'Documents', path: '/documents', icon: DocumentsIcon, essential: false },
  { name: 'notes', label: 'Notes & reminders', path: '/notes', icon: BellIcon, essential: false },
  { name: 'insights', label: 'Insights', path: '/insights', icon: InsightsIcon, essential: false },
  { name: 'settings', label: 'Settings', path: '/settings', icon: SettingsIcon, essential: true },
];

export function visibleNav(calm: boolean): readonly NavItem[] {
  return calm ? NAV_ITEMS.filter((item) => item.essential) : NAV_ITEMS;
}
