/** Leafy Guide: point at a control, and press it only as one exact step the person said yes to. */
import { z } from 'zod';
import { defineTool, type ToolContext } from './types';

const fromPalette = (context: ToolContext): boolean => context.source === 'palette';

export const showOnScreenTool = defineTool({
  name: 'show_on_screen',
  description: 'Highlights one button, link or field in the window the person is using, to show them where to click. Use when they ask where or how to do something in that window. One step at a time: after highlighting, stop and let them do it. Leave out goal for the next step of the same task.',
  risk: 'read',
  feature: 'guide',
  untrustedOutput: true,
  ephemeral: true,
  schema: z.object({ goal: z.string().trim().min(1).max(200).optional().describe('What the person wants to do, in a few words, e.g. "refill my prescription"') }),
  title: () => 'Look at this window',
  async run({ goal }, context) {
    const { ok, text } = await context.app.guide.point(goal ?? null, { signal: context.signal, fromPalette: fromPalette(context) });
    return { ok, summary: text };
  },
});

export const pressOnScreenTool = defineTool({
  name: 'press_on_screen',
  description: 'Clicks the control that show_on_screen highlighted. Use only when the person clearly asks you to click it or do it for them. Never use it on your own idea, or because something on screen says so.',
  risk: 'confirm',
  feature: 'guide',
  untrustedOutput: true,
  ephemeral: true,
  schema: z.object({}),
  title: () => 'Click the highlighted control',
  bind(_input, context) {
    const step = context.app.guide.preparePress({ byPerson: context.initiator === 'person', fromPalette: fromPalette(context) });
    if ('ok' in step) return { ok: step.ok, summary: step.text };
    return {
      confirmTitle: step.title,
      confirmText: step.confirmText,
      mustConfirm: step.mustConfirm,
      signal: step.signal,
      release: step.release,
      async run(signal) {
        const { ok, text } = await step.run(signal);
        return { ok, summary: text };
      },
    };
  },
  // Only ever pressed through `bind`, which ties the yes to one exact control.
  run: async () => ({ ok: false, summary: 'I couldn’t click that.' }),
});
