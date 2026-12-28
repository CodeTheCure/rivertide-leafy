import type { AppContext } from '../../services';
import { OK } from '../ok';
import type { Handle } from '../types';

/** guide:* — the overlay asks what to draw and reports when it is on screen (guide window only). */
export function registerGuideHandlers(ctx: AppContext, handle: Handle): void {
  handle('guide:view', () => ctx.windows.guide.view());
  handle('guide:painted', ({ seq }) => {
    ctx.windows.guide.painted(seq);
    return OK;
  });
}
