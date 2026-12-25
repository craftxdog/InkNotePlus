import type { InkNoteApi } from '../../src/preload/api';
import { defaultPreferences } from '../../src/shared/preferences';
import { success } from '../../src/shared/ipc';
import { emptyLibrary } from '../../src/shared/library';
import {
  failure,
  type NoteChangedEvent,
  type NoteProjection,
} from '../../src/shared/ipc';

export const firstNote: NoteProjection = {
  id: '5a5115f8-747f-416d-82d5-d9c12e34d323',
  title: 'First',
  body: 'First body',
  isPinned: false,
  createdAt: '2026-10-30T12:00:00.000Z',
  updatedAt: '2026-10-30T12:00:00.000Z',
  deletedAt: null,
  revision: 1,
};

export const secondNote: NoteProjection = {
  ...firstNote,
  id: '6a5115f8-747f-416d-82d5-d9c12e34d323',
  title: 'Second',
  body: 'Second body',
  updatedAt: '2026-10-30T13:00:00.000Z',
};

export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

export function createApi(overrides: Partial<InkNoteApi['notes']> = {}) {
  const listeners = new Set<(event: NoteChangedEvent) => void>();
  let preferences = { ...defaultPreferences };
  const backupStatus = {
    directory: null,
    state: 'idle',
    lastCompletedAt: null,
  } as const;
  const api: InkNoteApi = {
    transfer: {
      backupStatus: async () => success(backupStatus),
      chooseBackupDirectory: async () => success(null),
      enableBackup: async () => success(backupStatus),
      disableBackup: async () => success(backupStatus),
      runBackup: async () => success(backupStatus),
      restoreBackup: async () => success(null),
      backupCopies: async () => success([]),
      restoreBackupCopy: async () => success(null),
      verifyBackup: async () => success({ notes: 0, images: 0, copies: 0 }),
      revealBackup: async () => success(null),
      shareNote: async () => success(null),
      exportNote: async () => success(null),
      exportLibrary: async () => success(null),
      importNotes: async () => success(null),
      exportNotes: async () => success(null),
      onBackupChanged: () => () => {},
    },
    images: {
      importFile: async () => success(null),
      write: async () => success(null),
    },
    themes: {
      list: async () => ({ ok: true, data: [] }),
      browse: async () => ({ ok: true, data: [] }),
      install: async () => ({ ok: false, error: { code: 'unavailable' } }),
      importFolder: async () => ({ ok: false, error: { code: 'cancelled' } }),
      remove: async () => ({ ok: true, data: [] }),
      getCustomStyles: async () => ({ ok: true, data: '' }),
      setCustomStyles: async (css) => ({ ok: true, data: css }),
      onCustomStylesChanged: () => () => {},
    },
    onBeforeClose: () => () => {},
    onMenuCommand: () => () => {},
    openNoteWindow: async () => success(true),
    plugins: {
      list: async () => success([]),
      install: async () => success(null),
      remove: async () => success(true),
      load: async () => success(null),
      loadNative: async () => success(null),
      browse: async () => success([]),
      installFromCatalog: async () => failure('unavailable'),
      openInit: async () => success(true),
    },
    sync: {
      status: async () => failure('unavailable'),
      connect: async () => failure('unavailable'),
      disconnect: async () => failure('unavailable'),
      run: async () => failure('unavailable'),
      diagnose: async () => success([]),
      onChange: () => () => {},
    },
    ai: {
      status: async () =>
        success({ hasKey: false, persisted: true, fromEnvironment: false }),
      setKey: async () => failure('unavailable'),
      clearKey: async () => failure('unavailable'),
      run: async () => success({ status: 'disabled' as const }),
      cancel: async () => success(true),
    },
    github: {
      snippet: async () => success({ status: 'failed' as const }),
      status: async () => success(false),
      setToken: async () => success(true),
      clearToken: async () => success(false),
      connect: async () => success({ status: 'not_configured' as const }),
      connectWait: async () => success({ status: 'cancelled' as const }),
      connectCancel: async () => success(true),
      account: async () => success(null),
    },
    localApi: {
      status: async () => failure('unavailable'),
      regenerate: async () => failure('unavailable'),
      restart: async () => success(true),
      onChange: () => () => {},
      mcpClient: async () => ({
        ok: false,
        error: { code: 'unavailable' },
      }),
    },
    keymap: {
      get: async () => success({ path: '', entries: [], errors: [] }),
      open: async () => success(true),
      onChange: () => () => {},
    },
    setWindowBackground: async () => success(true),
    setWindowOpacity: async () => success(true),
    reloadWindow: async () => success(true),
    links: {
      openExternal: async () => success(true),
      fetchTitle: async () => success(null),
      onOpenNote: () => () => {},
    },
    library: {
      get: async () => success(emptyLibrary),
      getActivity: async () => success([]),
      createNotebook: async () => failure('unavailable'),
      setNotebookIcon: async () => failure('unavailable'),
      renameNotebook: async () => failure('unavailable'),
      moveNotebook: async () => failure('unavailable'),
      deleteNotebook: async () => failure('unavailable'),
      updateTag: async () => failure('unavailable'),
      deleteTag: async () => failure('unavailable'),
    },
    preferences: {
      get: async () =>
        success({
          preferences,
          styleNonce: 'testNonce012345678901234567890123',
          platform: 'linux',
        }),
      update: async (patch) => {
        preferences = { ...preferences, ...patch };
        return success(preferences);
      },
    },
    notes: {
      create: async () => failure('unavailable'),
      update: async () => failure('unavailable'),
      list: async () => failure('unavailable'),
      search: async () => failure('unavailable'),
      moveToTrash: async () => failure('unavailable'),
      restore: async () => failure('unavailable'),
      manageTrash: async () => failure('unavailable'),
      listRevisions: async () => failure('unavailable'),
      getRevision: async () => failure('unavailable'),
      ...overrides,
    },
    onNoteChanged(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    api,
    get listenerCount() {
      return listeners.size;
    },
    emitNoteChanged(event: NoteChangedEvent) {
      for (const listener of listeners) listener(event);
    },
  };
}
