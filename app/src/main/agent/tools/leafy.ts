/** Leafy's own surfaces: open_leafy (dashboard pages) and start_dictation. */
import { z } from 'zod';
import { defineTool, ok } from './types';

export const LEAFY_PAGES = {
  home: { route: '/', label: 'Leafy' },
  history: { route: '/history', label: 'your history' },
  chat: { route: '/chat', label: 'chat' },
  knowledge: { route: '/knowledge', label: 'your knowledge' },
  documents: { route: '/documents', label: 'your documents' },
  notes: { route: '/notes', label: 'notes and reminders' },
  insights: { route: '/insights', label: 'your insights' },
  settings: { route: '/settings', label: 'Leafy settings' },
} as const;
export type LeafyPage = keyof typeof LEAFY_PAGES;
const PAGE_NAMES = Object.keys(LEAFY_PAGES) as [LeafyPage, ...LeafyPage[]];

/** Delay so the current voice session can finish before dictation starts listening. */
export const DICTATION_START_DELAY_MS = 500;

export const openLeafyTool = defineTool({
  name: 'open_leafy',
  description: 'Open a page of the Leafy dashboard: home, history, chat, knowledge, documents, notes (and reminders), insights or settings.',
  risk: 'act',
  schema: z.object({ page: z.enum(PAGE_NAMES) }),
  title: ({ page }) => `Open ${LEAFY_PAGES[page].label}`,
  async run({ page }, context) {
    context.app.windows.dashboard.show(LEAFY_PAGES[page].route);
    return ok(`Opened ${LEAFY_PAGES[page].label}.`);
  },
});

export const startDictationTool = defineTool({
  name: 'start_dictation',
  description: 'Start a hands-free dictation: Leafy listens and types what the person says at their cursor.',
  risk: 'act',
  schema: z.object({}),
  title: () => 'Start dictation',
  async run(_input, context) {
    setTimeout(() => context.app.voice.start('dictate', 'leafy'), DICTATION_START_DELAY_MS);
    return ok('Okay, I’m listening.');
  },
});
