import type { AppContext } from '../../services';
import type { Handle } from '../types';

/** trail:* — Settings shows what "Where was I?" keeps, and erases it on request (dashboard only). */
export function registerTrailHandlers(ctx: AppContext, handle: Handle): void {
  handle('trail:status', () => ctx.trail.status());
  handle('trail:forget', () => {
    ctx.trail.forget();
    return ctx.trail.status();
  });
}
