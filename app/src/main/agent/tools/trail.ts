/** "Where was I?": the answer comes from main/trail, which decides what may be read or shared. */
import { z } from 'zod';
import { defineTool, ok } from './types';

export const whereWasITool = defineTool({
  name: 'where_was_i',
  description: 'Reminds the person what they were just working on. Use when they ask where they were, what they were doing, or say they lost their thread. Repeat the summary kindly and keep its offer. Never say or hint that they forgot something.',
  risk: 'read',
  feature: 'trail',
  untrustedOutput: true,
  ephemeral: true,
  schema: z.object({}),
  title: () => 'Look at where you were',
  async run(_input, context) {
    const { text, reopen } = await context.app.trail.answer({ allowAi: context.initiator === 'person', signal: context.signal });
    if (reopen) context.offer?.({ tool: 'open_app', input: { name: reopen.name }, mention: reopen.name });
    return ok(text);
  },
});
