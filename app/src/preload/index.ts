/**
 * Preload (sandboxed): exposes `window.leafy` and nothing else. Bundled to
 * dist-electron/preload.cjs; it may only require 'electron'.
 */
import { contextBridge, ipcRenderer } from 'electron';
import { createBridge } from './bridge';

contextBridge.exposeInMainWorld('leafy', createBridge(ipcRenderer, process.platform));
