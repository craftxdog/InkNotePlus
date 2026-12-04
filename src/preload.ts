import { contextBridge, ipcRenderer } from 'electron';

import { createInkNoteApi } from './preload/api';

const api = createInkNoteApi(ipcRenderer);
// With plugins enabled the main window runs without context isolation (as in
// Inkdrop), where contextBridge is unavailable and the page shares this world.
if (process.contextIsolated) contextBridge.exposeInMainWorld('inkNote', api);
else (globalThis as unknown as { inkNote: typeof api }).inkNote = api;
