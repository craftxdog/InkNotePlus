import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './renderer/app';
import {
  noteWindowNotebook,
  noteWindowTarget,
} from './renderer/state/note-window';
import { forgetOldEditorSessions } from './renderer/editor/editor-session';
import { createWorkspaceStore } from './renderer/state/workspace-store';
import {
  clearWorkspaceSession,
  readWorkspaceSession,
  writeWorkspaceSession,
} from './renderer/state/workspace-session';

// The browser drops sessionStorage when the window closes, so the open note and
// each reading position live in localStorage and survive a restart.
forgetOldEditorSessions(localStorage);

const container = document.getElementById('root');
if (!container) throw new Error('InkNote root element is missing.');

const noteWindow = noteWindowTarget(location.search);
const store = createWorkspaceStore(
  window.inkNote,
  noteWindow
    ? undefined
    : // A reload always returns to the note; a restart only if the user wants it.
      (readWorkspaceSession(sessionStorage) ??
        readWorkspaceSession(localStorage)),
  noteWindow,
  noteWindowNotebook(location.search),
);
const saveSession = (state: ReturnType<typeof store.getState>) => {
  writeWorkspaceSession(sessionStorage, state);
  if (state.preferences.reopenLastNote)
    writeWorkspaceSession(localStorage, state);
  else clearWorkspaceSession(localStorage);
};
const stopSession = store.subscribe((state, previous) => {
  if (
    !noteWindow &&
    (state.activeNoteId !== previous.activeNoteId ||
      state.navigation !== previous.navigation ||
      state.searchQuery !== previous.searchQuery ||
      state.searchGlobal !== previous.searchGlobal ||
      state.mainLayout !== previous.mainLayout ||
      state.noteHistory !== previous.noteHistory ||
      state.preferences.reopenLastNote !==
        previous.preferences.reopenLastNote ||
      state.noteList.status !== previous.noteList.status)
  )
    saveSession(state);
});
const root = createRoot(container);
root.render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
);

window.addEventListener('beforeunload', (event) => {
  const state = store.getState();
  if (!noteWindow) saveSession(state);
  if (
    state.document.isDirty ||
    state.noteList.isSaving ||
    Object.values(state.parkedDrafts).some((draft) => draft.isDirty) ||
    state.customStylesDraft !== null
  ) {
    event.preventDefault();
    event.returnValue = '';
  }
});
window.addEventListener(
  'pagehide',
  () => {
    if (!noteWindow) saveSession(store.getState());
    stopSession();
    root.unmount();
  },
  { once: true },
);
