/** `appointment:*` channels. */
import { readRivertideNotes } from '../../data/rivertide-notes';
import type { RegisterHandlers } from '../types';

export const registerAppointmentHandlers: RegisterHandlers = (ctx, handle) => {
  handle('appointment:rivertide', () => readRivertideNotes(ctx.paths.userData), { allow: ['dashboard'] });
};
