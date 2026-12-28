import type { VoiceMode } from '@shared/types';
import { Badge } from '../../ui/components';
import { ChatIcon, NoteIcon, SproutIcon, type AppIcon } from '../../ui/icons';

export const MODE_LABELS: Readonly<Record<VoiceMode, string>> = {
  dictate: 'Dictation',
  ask: 'Ask',
  command: 'Leafy',
};

export const MODE_ICONS: Readonly<Record<VoiceMode, AppIcon>> = { dictate: NoteIcon, ask: ChatIcon, command: SproutIcon };

/** Mode as text + icon (never colour alone). */
export function ModeBadge({ mode }: { readonly mode: VoiceMode }) {
  if (mode === 'ask') return <Badge tone="ask" icon={ChatIcon}>{MODE_LABELS.ask}</Badge>;
  if (mode === 'command') return <Badge tone="accent" icon={SproutIcon}>{MODE_LABELS.command}</Badge>;
  return <Badge icon={NoteIcon}>{MODE_LABELS.dictate}</Badge>;
}
