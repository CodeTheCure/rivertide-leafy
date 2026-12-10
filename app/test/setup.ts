import { vi } from 'vitest';

vi.mock('electron', () => ({
  app: {},
  BrowserWindow: class {},
  clipboard: {},
  dialog: {},
  globalShortcut: {},
  ipcMain: {},
  Menu: {},
  nativeImage: {},
  Notification: class {
    show() {}
  },
  powerMonitor: {},
  protocol: {},
  safeStorage: {},
  screen: {},
  session: {},
  shell: {},
  systemPreferences: {},
  Tray: class {},
  utilityProcess: {},
  webContents: {},
}));

if (typeof HTMLMediaElement !== 'undefined') {
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  HTMLMediaElement.prototype.pause = () => undefined;
}
