import type { NoteWindowTarget } from './note-window';
import { emptyKeymap } from '../../shared/keymap-file';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { createDraftPersistence, startAutosave } from './draft-persistence';
import { updateTaskMarker } from '../editor/markdown-source-map';

import type { InkNoteApi } from '../../preload/api';
import type {
  AppErrorCode,
  NoteChangedEvent,
  NoteProjection,
} from '../../shared/ipc';
import { failure, success } from '../../shared/ipc';
import { linkedNoteId } from '../../shared/note-link';
import {
  emptyDocument,
  duplicateTitle,
  mergeNote,
  selectDocument,
  toDocument,
} from './note-projection';
import type { WorkspaceStore } from './workspace-types';
import {
  defaultPreferences,
  preferencesPatchSchema,
} from '../../shared/preferences';
import { emptyLibrary, defaultNoteMetadata } from '../../shared/library';
import {
  activeListFilter,
  createLibraryActions,
  metadataForNewNote,
  matchesNavigation,
} from './library-actions';
import { loadNoteWindow } from './note-loading';
import { createThemeActions } from './theme-actions';
import type { WorkspaceSession } from './workspace-session';
import { resolveShellLayout } from '../layout/shell-layout';

function visibleSelection(
  ids: readonly string[],
  notes: readonly NoteProjection[],
) {
  if (ids.length < 2) return [];
  const visible = new Set(notes.map(({ id }) => id));
  const selected = ids.filter((id) => visible.has(id));
  return selected.length > 1 ? selected : [];
}

export function createWorkspaceStore(
  api: InkNoteApi,
  initialSession?: WorkspaceSession,
  noteWindow: NoteWindowTarget | null = null,
  newNoteNotebook: string | null = null,
) {
  let requestId = 0;
  let restoringNoteId = initialSession?.activeNoteId ?? null;
  let linkRequest = 0;
  let linkedDocument: {
    id: string;
    navigation: WorkspaceStore['navigation'];
    scopeId: string | null;
    query: string;
  } | null = null;
  let generation = 0;
  let connections = 0;
  let unsubscribe: (() => void) | undefined;
  let preferenceQueue = Promise.resolve();
  let preferenceRevision = 0;
  let confirmedPreferences = defaultPreferences;
  let stopAutosave: (() => void) | undefined;
  let stopClose: (() => void) | undefined;
  let stopStyles: (() => void) | undefined;
  let stopNoteLinks: (() => void) | undefined;
  let stopKeymap: (() => void) | undefined;
  let stopSync: (() => void) | undefined;
  let pluginNoticeId = 0;
  const pluginRunners = new Map<
    string,
    (command: string, target?: EventTarget | null) => boolean | void
  >();
  let historyRequest = 0;
  let historyTarget: string | null = null;

  const store: StoreApi<WorkspaceStore> = createStore<WorkspaceStore>()((
    set,
    get,
  ) => {
    const persistence = createDraftPersistence(api, set, get, () => generation);
    const reportFailure = (errorCode: AppErrorCode) =>
      set((state) => ({
        noteList: { ...state.noteList, status: 'error', errorCode },
      }));

    const refreshNotes = async (
      append = false,
      preserveLoaded = false,
    ): Promise<void> => {
      const currentRequest = ++requestId;
      const query = get().searchQuery;
      const offset = append ? get().noteList.notes.length : 0;
      const filter = activeListFilter(get());
      // Persistence refreshes the current query in the background. Keep the
      // visible list in place instead of flashing its loading row on every save.
      if (!preserveLoaded || get().noteList.status !== 'ready')
        set((state) => ({
          noteList: { ...state.noteList, status: 'loading', errorCode: null },
        }));
      try {
        const count =
          preserveLoaded && !append
            ? Math.max(50, Math.ceil(get().noteList.notes.length / 50) * 50)
            : 50;
        const result = await loadNoteWindow(
          api,
          query,
          filter,
          offset,
          count,
          () => currentRequest === requestId,
        );
        if (!result) return;
        if (currentRequest !== requestId) return;
        if (!result.ok) {
          reportFailure(result.error.code);
          return;
        }
        let restoredNote: NoteProjection | undefined;
        const restoring = restoringNoteId;
        if (
          restoring &&
          !result.data.notes.some(({ id }) => id === restoring)
        ) {
          const input = { ...filter, id: restoring, limit: 1 };
          const restored = query
            ? await api.notes.search({ ...input, query })
            : await api.notes.list(input);
          if (currentRequest !== requestId) return;
          if (!restored.ok) {
            reportFailure(restored.error.code);
            return;
          }
          restoredNote = restored.data.find(({ id }) => id === restoring);
          if (restoredNote) {
            const state = get();
            linkedDocument = {
              id: restoredNote.id,
              navigation: state.navigation,
              scopeId: state.preferences.notebookScopeId,
              query: state.searchQuery,
            };
          }
        }
        restoringNoteId = null;
        if (restoredNote)
          set((state) =>
            selectDocument(state, restoredNote.id, [restoredNote]),
          );
        set((state) => {
          const notes = append
            ? [
                ...state.noteList.notes,
                ...result.data.notes.filter(
                  (note) =>
                    !state.noteList.notes.some(
                      (existing) => existing.id === note.id,
                    ),
                ),
              ]
            : result.data.notes;
          const inList = notes.some(({ id }) => id === state.activeNoteId);
          const selectedNoteIds = visibleSelection(
            state.selectedNoteIds,
            notes,
          );
          const activeNoteId = inList
            ? state.activeNoteId
            : (selectedNoteIds[0] ?? notes[0]?.id ?? null);
          const preserveLink =
            linkedDocument?.id === state.document.noteId &&
            linkedDocument?.navigation === state.navigation &&
            linkedDocument.scopeId === state.preferences.notebookScopeId &&
            linkedDocument.query === state.searchQuery;
          const preserveDraft =
            (preserveLoaded || state.noteList.isCreating) &&
            !state.searchQuery &&
            state.tagFilter.every((tag) =>
              state.document.metadata.tags.includes(tag),
            ) &&
            matchesNavigation(
              state.document.metadata,
              state.navigation,
              state.preferences,
              state.library.notebooks,
            );
          return {
            selectedNoteIds,
            ...(!inList &&
            state.document.noteId &&
            (preserveLink || preserveDraft)
              ? {}
              : selectDocument(state, activeNoteId, notes)),
            noteList: {
              ...state.noteList,
              notes,
              status: 'ready',
              errorCode: null,
              hasMore: result.data.hasMore,
            },
          };
        });
        void get().refreshLibrary();
      } catch {
        if (currentRequest === requestId) reportFailure('unavailable');
      }
    };

    const applyNote = (note: NoteProjection) =>
      set((state) => {
        const notes = state.searchQuery
          ? state.noteList.notes
          : mergeNote(state.noteList.notes, note);
        const activeNoteId = notes.some(({ id }) => id === state.activeNoteId)
          ? state.activeNoteId
          : (notes[0]?.id ?? null);
        return {
          ...selectDocument(state, activeNoteId, notes),
          selectedNoteIds: visibleSelection(state.selectedNoteIds, notes),
          noteList: {
            ...state.noteList,
            notes,
            status: 'ready',
            errorCode: null,
          },
        };
      });

    const onNoteChanged = (event: NoteChangedEvent) => {
      if (event.type === 'trashed' && get().activeNoteId === event.note.id)
        get().selectNote(null);
      else if (
        get().activeNoteId === event.note.id &&
        !get().document.isDirty &&
        event.note.revision >= (get().document.revision ?? 0)
      )
        set({ document: toDocument(event.note) });
      if (
        get().searchQuery ||
        get().preferences.notebookScopeId ||
        get().navigation.type !== 'all' ||
        get().noteList.status === 'loading' ||
        get().noteList.hasMore ||
        get().noteList.notes.length >= 50 ||
        get().tagFilter.length > 0 ||
        get().preferences.noteSort !== 'updated-desc'
      ) {
        void refreshNotes(false, true);
      } else {
        applyNote(event.note);
      }
      void get().refreshLibrary();
    };

    return {
      noteHistory: initialSession?.noteHistory ?? { ids: [], index: -1 },
      async navigateHistory(direction) {
        const request = ++historyRequest;
        const { ids, index } = get().noteHistory;
        try {
          for (
            let next = index + direction;
            next >= 0 && next < ids.length;
            next += direction
          ) {
            historyTarget = ids[next];
            const result = await get().openNoteLink(
              `inknote://note/${ids[next]}`,
            );
            if (request !== historyRequest || (result.ok && !result.data))
              return false;
            if (result.ok && result.data) {
              set({ noteHistory: { ids, index: next } });
              return true;
            }
            if (!result.ok && result.error.code !== 'not_found') return false;
          }
          return false;
        } finally {
          if (request === historyRequest) historyTarget = null;
        }
      },
      setWindowBackground: api.setWindowBackground,
      onMenuCommand: (listener) => api.onMenuCommand(listener),
      openKeymapFile: () => api.keymap.open(),
      getActivity: (input) => api.library.getActivity(input),
      aiAssistant: null,
      setAiAssistant: (aiAssistant) => set({ aiAssistant }),
      githubSnippetOpen: false,
      setGithubSnippetOpen: (githubSnippetOpen) => set({ githubSnippetOpen }),
      syncApi: api.sync,
      allowRemoteImages(noteId) {
        const notes = get().preferences.remoteImageNotes;
        if (notes.includes(noteId)) return;
        void get().updatePreferences({
          remoteImageNotes: [...notes, noteId].slice(-1000),
        });
      },
      pluginApi: api,
      pluginCommands: [],
      pluginKeymaps: {},
      pluginStatuses: {},
      pluginNotices: [],
      addPluginNotice: (notice) =>
        set((state) => ({
          pluginNotices: [
            ...state.pluginNotices.slice(-4),
            { ...notice, id: ++pluginNoticeId },
          ],
        })),
      dismissPluginNotice: (id) =>
        set((state) => ({
          pluginNotices: state.pluginNotices.filter((item) => item.id !== id),
        })),
      setPluginStatus: (plugin, status) =>
        set((state) => ({
          pluginStatuses: { ...state.pluginStatuses, [plugin]: status },
        })),
      setPluginKeymap: (plugin, keymap) =>
        set((state) => ({
          pluginKeymaps: { ...state.pluginKeymaps, [plugin]: keymap },
        })),
      addPluginCommands: (plugin, names) =>
        set((state) => ({
          pluginCommands: [
            ...state.pluginCommands.filter(
              (item) => !names.includes(item.name),
            ),
            ...names.map((name) => ({ plugin, name })),
          ],
        })),
      removePluginCommands: (plugin, names) =>
        set((state) => ({
          pluginCommands: state.pluginCommands.filter(
            (item) => item.plugin !== plugin || !names.includes(item.name),
          ),
        })),
      clearPlugin: (plugin) =>
        set((state) => {
          const { [plugin]: _keymap, ...pluginKeymaps } = state.pluginKeymaps;
          const { [plugin]: _status, ...pluginStatuses } = state.pluginStatuses;
          return {
            pluginKeymaps,
            pluginStatuses,
            pluginCommands: state.pluginCommands.filter(
              (item) => item.plugin !== plugin,
            ),
          };
        }),
      registerPluginRunner(plugin, run) {
        pluginRunners.set(plugin, run);
        return () => pluginRunners.delete(plugin);
      },
      runPluginCommand(name, target) {
        const command = get().pluginCommands.find((item) => item.name === name);
        const run = command && pluginRunners.get(command.plugin);
        return run ? run(name, target) !== false : false;
      },
      runAi: (request) => api.ai.run(request),
      cancelAi: (requestId) => api.ai.cancel(requestId),
      getAiStatus: (provider) => api.ai.status(provider),
      setAiKey: (provider, key) => api.ai.setKey(provider, key),
      clearAiKey: (provider) => api.ai.clearKey(provider),
      fetchGithubSnippet: (url) => api.github.snippet(url),
      getGithubTokenStatus: () => api.github.status(),
      setGithubToken: (token) => api.github.setToken(token),
      clearGithubToken: () => api.github.clearToken(),
      connectGithub: () => api.github.connect(),
      waitForGithub: () => api.github.connectWait(),
      cancelGithubConnect: () => api.github.connectCancel(),
      getGithubAccount: () => api.github.account(),
      getLocalApiStatus: () => api.localApi.status(),
      regenerateLocalApiPassword: () => api.localApi.regenerate(),
      restartForKeychain: () => api.localApi.restart(),
      onLocalApiChanged: (listener) => api.localApi.onChange(listener),
      mcpClient: (action) => api.localApi.mcpClient(action),
      keymap: emptyKeymap,
      reloadWindow: api.reloadWindow,
      transfer: {
        ...api.transfer,
        async enableBackup() {
          if (!(await get().flushDrafts())) return failure('conflict');
          return api.transfer.enableBackup();
        },
        async runBackup() {
          if (!(await get().flushDrafts())) return failure('conflict');
          return api.transfer.runBackup();
        },
        async restoreBackup() {
          if (!(await get().flushDrafts())) return failure('conflict');
          const result = await api.transfer.restoreBackup();
          if (result.ok && result.data) await refreshNotes(false, true);
          return result;
        },
        async restoreBackupCopy(id) {
          if (!(await get().flushDrafts())) return failure('conflict');
          const result = await api.transfer.restoreBackupCopy(id);
          if (result.ok && result.data) await refreshNotes(false, true);
          return result;
        },
        async shareNote(input) {
          if (!(await get().flushDrafts())) return failure('conflict');
          return api.transfer.shareNote(input);
        },
        async exportNote(input) {
          if (!(await get().flushDrafts())) return failure('conflict');
          return api.transfer.exportNote(input);
        },
        async exportLibrary() {
          if (!(await get().flushDrafts())) return failure('conflict');
          return api.transfer.exportLibrary();
        },
        async exportNotes(input) {
          if (!(await get().flushDrafts())) return failure('conflict');
          return api.transfer.exportNotes(input);
        },
        async importNotes(input) {
          if (!(await get().flushDrafts())) return failure('conflict');
          const result = await api.transfer.importNotes(input);
          if (result.ok && result.data) await refreshNotes();
          return result;
        },
      },
      importImage: (base64) =>
        base64 ? api.images.write(base64) : api.images.importFile(),
      ...createThemeActions(api, set, get),
      saveDraft: persistence.saveDraft,
      flushDrafts: persistence.flushDrafts,
      openExternalLink: (url) => api.links.openExternal(url),
      async fetchLinkTitle(url) {
        const result = await api.links.fetchTitle(url);
        return result.ok ? result.data : null;
      },
      async openNoteLink(url) {
        const id = linkedNoteId(url);
        if (!id) return failure('invalid_input');
        const initial = get();
        const request = ++linkRequest;
        const currentGeneration = generation;
        const cached = initial.noteList.notes.find(
          (note) => note.id === id && !note.deletedAt,
        );
        const result = cached
          ? success([cached])
          : await api.notes.list({ id, limit: 1 });
        const state = get();
        if (
          request !== linkRequest ||
          currentGeneration !== generation ||
          state.activeNoteId !== initial.activeNoteId ||
          state.navigation !== initial.navigation ||
          state.searchQuery !== initial.searchQuery
        )
          return success(false);
        if (!result.ok) return result;
        const note = result.data.find(
          (value) => value.id === id && !value.deletedAt,
        );
        if (!note) return failure('not_found');
        if (state.navigation.type === 'trash') {
          await state.navigate({ type: 'all' });
          if (request !== linkRequest || currentGeneration !== generation)
            return success(false);
        }
        const current = get();
        linkedDocument = {
          id,
          navigation: current.navigation,
          scopeId: current.preferences.notebookScopeId,
          query: current.searchQuery,
        };
        set((value) => ({
          ...selectDocument(value, id, [note]),
          selectedNoteIds: [],
        }));
        return success(true);
      },
      searchLinkNotes(query) {
        const title = query.trim();
        return api.notes.list({
          limit: 10,
          ...(title ? { titleContains: title } : {}),
        });
      },
      createLinkedNote(title) {
        const { navigation, preferences } = get();
        return api.notes.create({
          title,
          body: '',
          metadata: metadataForNewNote(navigation, preferences),
        });
      },
      ...createLibraryActions(api, set, get, () => generation),
      navigation: initialSession?.navigation ?? { type: 'all' },
      library: emptyLibrary,
      notebookDialogOpen: false,
      notebookDialogParentId: null,
      preferences: defaultPreferences,
      styleNonce: null,
      platform: 'linux',
      preferencesError: false,
      settingsOpen: false,
      settingsSection: 'general',
      setSettingsOpen(settingsOpen) {
        set({ settingsOpen, settingsSection: 'general' });
      },
      openSettings(settingsSection) {
        set({ settingsOpen: true, settingsSection });
      },
      updatePreferences(patch) {
        const parsed = preferencesPatchSchema.safeParse(patch);
        if (!parsed.success) {
          set({ preferencesError: true });
          return Promise.resolve();
        }
        const revision = ++preferenceRevision;
        const commit = (
          preferences: typeof defaultPreferences,
          preferencesError: boolean,
        ) => {
          const old = get().preferences;
          set({ preferences, preferencesError });
          if (
            old.notebookScopeId !== preferences.notebookScopeId ||
            old.noteSort !== preferences.noteSort ||
            JSON.stringify(old.expandedNotebookIds) !==
              JSON.stringify(preferences.expandedNotebookIds)
          )
            void refreshNotes(false, true);
        };
        const currentGeneration = generation;
        set((state) => ({
          preferences: { ...state.preferences, ...parsed.data },
          preferencesError: false,
        }));
        preferenceQueue = preferenceQueue.then(async () => {
          try {
            const result = await api.preferences.update(parsed.data);
            if (currentGeneration !== generation) return;
            if (result.ok) confirmedPreferences = result.data;
            if (revision === preferenceRevision)
              commit(
                result.ok ? result.data : confirmedPreferences,
                !result.ok,
              );
          } catch {
            if (
              revision === preferenceRevision &&
              currentGeneration === generation
            )
              commit(confirmedPreferences, true);
          }
        });
        return preferenceQueue;
      },
      activeNoteId: initialSession?.activeNoteId ?? null,
      selectedNoteIds: [],
      tagFilter: [],
      libraryDialog: null,
      setLibraryDialog(libraryDialog) {
        set({ libraryDialog });
      },
      openNoteAction(kind, ids) {
        const { selectedNoteIds, activeNoteId } = get();
        const targets =
          ids ??
          (selectedNoteIds.length
            ? selectedNoteIds
            : activeNoteId
              ? [activeNoteId]
              : []);
        if (!targets.length) return false;
        set({ libraryDialog: { kind, ids: targets } });
        return true;
      },
      searchQuery: initialSession?.searchQuery ?? '',
      searchGlobal: initialSession?.searchGlobal ?? false,
      sidebarDrawerOpen: false,
      noteWindow,
      openNoteWindow: (noteId, options) =>
        options
          ? api.openNoteWindow(noteId, options)
          : api.openNoteWindow(noteId),
      // A note window shows only its note, without the library panels.
      mainLayout: initialSession?.mainLayout ?? {
        sidebarVisible: !noteWindow,
        distractionFreeEnabled: !!noteWindow,
      },
      noteList: {
        notes: [],
        status: 'idle',
        errorCode: null,
        isCreating: false,
        isSaving: false,
        hasMore: false,
      },
      document: emptyDocument,
      parkedDrafts: {},
      templatePickerOpen: false,
      commandPaletteOpen: false,
      commandPaletteQuery: '',
      setCommandPaletteOpen(commandPaletteOpen, commandPaletteQuery = '') {
        set({ commandPaletteOpen, commandPaletteQuery });
      },
      revisionsOpen: false,
      setRevisionsOpen(revisionsOpen) {
        set({ revisionsOpen });
      },
      listNoteRevisions: (id) => api.notes.listRevisions({ id }),
      getNoteRevision: (id, revision) =>
        api.notes.getRevision({ id, revision }),
      async restoreNoteVersion({ title, body }) {
        const id = get().document.noteId;
        if (!id || !(await get().flushDrafts())) return failure('unavailable');
        const current = await api.notes.list({ id, limit: 1 });
        if (!current.ok) return current;
        const note = current.data.find((item) => item.id === id);
        if (!note) return failure('not_found');
        const result = await api.notes.update({
          id,
          title,
          body,
          expectedRevision: note.revision,
          metadata: note.metadata,
          isPinned: note.isPinned,
        });
        if (result.ok) await refreshNotes(false, true);
        return result;
      },
      async exportNotes(input) {
        const result = await get().transfer.exportNotes(input);
        if (!result.ok || result.data)
          set({
            libraryDialog: {
              kind: 'export-result',
              summary: result.ok ? result.data : null,
            },
          });
      },
      async importNotes(kind, notebookId = null) {
        const result = await get().transfer.importNotes({ kind, notebookId });
        if (!result.ok || result.data)
          set({
            libraryDialog: {
              kind: 'import-result',
              summary: result.ok ? result.data : null,
            },
          });
      },
      previewFindOpen: false,
      setPreviewFindOpen(previewFindOpen) {
        set({ previewFindOpen });
      },
      imageViewer: null,
      setImageViewer(imageViewer) {
        set({ imageViewer });
      },
      outlineOpen: false,
      setOutlineOpen(outlineOpen) {
        set({ outlineOpen });
      },
      setTemplatePickerOpen(templatePickerOpen) {
        if (
          templatePickerOpen &&
          (!get().document.noteId ||
            get().document.body.trim() ||
            get().navigation.type === 'trash' ||
            get().document.metadata.isTemplate)
        )
          return;
        set({ templatePickerOpen });
      },
      getTemplateNotes(query = '', offset = 0) {
        return query.trim()
          ? api.notes.search({ query, templates: true, offset, limit: 100 })
          : api.notes.list({ templates: true, offset, limit: 100 });
      },
      async applyTemplate(source) {
        const document = get().document;
        if (
          !document.noteId ||
          document.body.trim() ||
          get().navigation.type === 'trash' ||
          document.metadata.isTemplate
        )
          return 'La plantilla sólo se puede aplicar a una nota vacía.';
        try {
          const { applyTemplate } =
            await import('../templates/template-engine');
          const next = applyTemplate(
            source,
            document.metadata,
            get().library.notebooks,
            new Date(),
            get().library.tags,
          );
          if (
            get().document.noteId !== document.noteId ||
            get().document.body.trim()
          )
            return 'La nota cambió mientras se preparaba la plantilla.';
          if (next.body.length > 1_000_000 || next.title.length > 512)
            return 'La plantilla supera el tamaño admitido de una nota.';
          get().updateDraft(next);
          set({ templatePickerOpen: false });
          return null;
        } catch (error) {
          return error instanceof Error
            ? error.message
            : 'No se pudo aplicar la plantilla.';
        }
      },
      async customizeTemplate(source) {
        if (get().noteList.isCreating) return;
        const epoch = generation;
        set((state) => ({ noteList: { ...state.noteList, isCreating: true } }));
        try {
          const result = await api.notes.create({
            title: source.title,
            body: source.body,
            metadata: {
              ...(source.metadata ?? defaultNoteMetadata),
              isTemplate: true,
            },
          });
          if (generation !== epoch) return;
          if (!result.ok) {
            reportFailure(result.error.code);
            return;
          }
          await get().navigate({ type: 'templates' });
          get().selectNote(result.data.id);
        } finally {
          if (generation === epoch)
            set((state) => ({
              noteList: { ...state.noteList, isCreating: false },
            }));
        }
      },
      connect(beforeFlush = () => {}) {
        connections += 1;
        if (connections === 1) {
          stopAutosave = startAutosave(store, persistence.save);
          stopClose = api.onBeforeClose(async () => {
            beforeFlush();
            await preferenceQueue;
            const stylesSaved = await get().flushThemeChanges();
            const notesSaved = await get().flushDrafts();
            return stylesSaved && notesSaved;
          });
          unsubscribe = api.onNoteChanged(onNoteChanged);
          const currentGeneration = generation;
          stopStyles = api.themes.onCustomStylesChanged((customStyles) =>
            set({ customStyles }),
          );
          void api.themes.list().then((result) => {
            if (generation !== currentGeneration) return;
            set({
              installedThemes: result.ok ? result.data : [],
              themesReady: true,
              themeError: result.ok ? null : result.error.code,
            });
          });
          void api.themes.getCustomStyles().then((result) => {
            if (generation === currentGeneration && result.ok)
              set({ customStyles: result.data });
          });
          const revision = preferenceRevision;
          const initialLoad = api.preferences
            .get()
            .then((result) => {
              if (currentGeneration !== generation) return undefined;
              if (!result.ok) {
                set({ preferencesError: true });
                return refreshNotes();
              }
              confirmedPreferences = result.data.preferences;
              set((state) => ({
                styleNonce: result.data.styleNonce,
                platform: result.data.platform,
                preferences:
                  revision === preferenceRevision
                    ? result.data.preferences
                    : state.preferences,
                preferencesError: false,
              }));
              return refreshNotes();
            })
            .catch(() => {
              if (currentGeneration !== generation) return undefined;
              set({ preferencesError: true });
              return refreshNotes();
            });
          stopKeymap = api.keymap.onChange((keymap) => set({ keymap }));
          // Notebooks and tags from other devices have no note event of their own.
          stopSync = api.sync.onChange((status) => {
            if (status.state === 'idle' && status.lastResult?.pulled)
              void get().refreshLibrary();
          });
          void api.keymap.get().then((result) => {
            if (generation === currentGeneration && result.ok)
              set({ keymap: result.data });
          });
          if (noteWindow)
            void initialLoad.then(async () => {
              if (currentGeneration !== generation) return;
              if (noteWindow === 'new') {
                // Inkdrop v6: the new note goes into the notebook it was made from.
                if (newNoteNotebook)
                  set({
                    navigation: { type: 'notebook', id: newNoteNotebook },
                  });
                return get().createNote();
              }
              const url = `inknote://note/${noteWindow}`;
              const opened = await get().openNoteLink(url);
              if (opened.ok && !opened.data) await get().openNoteLink(url);
            });
          // A link can start the app, so it waits for the first note list.
          stopNoteLinks = api.links.onOpenNote((url) => {
            void initialLoad.then(async () => {
              if (currentGeneration !== generation) return;
              const opened = await get().openNoteLink(url);
              if (opened.ok && !opened.data) await get().openNoteLink(url);
            });
          });
        }
        let disconnected = false;
        return () => {
          if (disconnected) return;
          disconnected = true;
          connections -= 1;
          if (connections === 0) {
            stopAutosave?.();
            stopAutosave = undefined;
            stopClose?.();
            stopClose = undefined;
            stopStyles?.();
            stopStyles = undefined;
            unsubscribe?.();
            unsubscribe = undefined;
            stopNoteLinks?.();
            stopNoteLinks = undefined;
            stopKeymap?.();
            stopKeymap = undefined;
            stopSync?.();
            stopSync = undefined;
            requestId += 1;
            generation += 1;
            set((state) => ({
              noteList: {
                ...state.noteList,
                isCreating: false,
                isSaving: false,
              },
            }));
          }
        };
      },
      refreshNotes: (preserveLoaded = false) =>
        refreshNotes(false, preserveLoaded),
      async loadMoreNotes() {
        if (get().noteList.hasMore && get().noteList.status !== 'loading')
          await refreshNotes(true);
      },
      async setSearchQuery(query) {
        set({ searchQuery: query.trim(), selectedNoteIds: [] });
        await refreshNotes();
      },
      async setSearchGlobal(searchGlobal) {
        set({
          searchGlobal,
          selectedNoteIds: [],
          ...(searchGlobal ? { navigation: { type: 'all' as const } } : {}),
        });
        await refreshNotes();
      },
      togglePin() {
        if (!get().document.noteId || get().navigation.type === 'trash') return;
        get().updateDraft({ isPinned: !get().document.isPinned });
        void get().saveDraft();
      },
      setNoteStatus(status) {
        if (!get().document.noteId || get().navigation.type === 'trash') return;
        get().updateDraft({ metadata: { ...get().document.metadata, status } });
      },
      selectNote(noteId) {
        linkRequest++;
        linkedDocument = null;
        set((state) => ({
          ...selectDocument(state, noteId),
          selectedNoteIds: [],
        }));
      },
      toggleNoteSelection(id) {
        const state = get();
        if (!state.noteList.notes.some((note) => note.id === id)) return;
        linkRequest++;
        linkedDocument = null;
        const selected = state.selectedNoteIds.length
          ? state.selectedNoteIds
          : state.activeNoteId
            ? [state.activeNoteId]
            : [];
        const next = selected.includes(id)
          ? selected.filter((selectedId) => selectedId !== id)
          : [...selected, id];
        set({
          ...selectDocument(
            state,
            next.includes(state.activeNoteId ?? '')
              ? state.activeNoteId
              : (next[0] ?? null),
          ),
          selectedNoteIds: next.length > 1 ? next : [],
        });
      },
      setSidebarVisible(visible) {
        set((state) => ({
          sidebarDrawerOpen: false,
          mainLayout: { ...state.mainLayout, sidebarVisible: visible },
        }));
      },
      toggleSidebar(width) {
        const state = get();
        const resolved = resolveShellLayout(
          width,
          state.preferences,
          state.mainLayout,
        );
        if (!resolved.sidebarFits || state.mainLayout.distractionFreeEnabled)
          set({ sidebarDrawerOpen: !state.sidebarDrawerOpen });
        else state.setSidebarVisible(!state.mainLayout.sidebarVisible);
      },
      setSidebarDrawerOpen(open) {
        set({ sidebarDrawerOpen: open });
      },
      setDistractionFreeEnabled(enabled) {
        if (noteWindow) return;
        set((state) => ({
          sidebarDrawerOpen: false,
          mainLayout: { ...state.mainLayout, distractionFreeEnabled: enabled },
        }));
      },
      async createNote() {
        if (get().noteList.isCreating) return;
        const currentGeneration = generation;
        set((state) => ({
          noteList: { ...state.noteList, isCreating: true, errorCode: null },
        }));
        try {
          const result = await api.notes.create({
            title: 'Nota sin título',
            body: '',
            metadata: metadataForNewNote(
              get().navigation,
              get().preferences,
              get().tagFilter,
            ),
          });
          if (currentGeneration !== generation) return;
          if (!result.ok) {
            reportFailure(result.error.code);
            return;
          }
          requestId += 1;
          set((state) => {
            const notes = mergeNote(
              state.searchQuery ? [] : state.noteList.notes,
              result.data,
            );
            return {
              ...selectDocument(state, result.data.id, notes),
              searchQuery: '',
              navigation:
                state.navigation.type === 'trash'
                  ? { type: 'all' }
                  : state.navigation,
              noteList: {
                ...state.noteList,
                notes,
                status: 'ready',
                errorCode: null,
              },
            };
          });
          await refreshNotes();
        } catch {
          if (currentGeneration === generation) reportFailure('unavailable');
        } finally {
          if (currentGeneration === generation)
            set((state) => ({
              noteList: { ...state.noteList, isCreating: false },
            }));
        }
      },
      async duplicateNotes(ids) {
        const state = get();
        const targets =
          ids ??
          (state.selectedNoteIds.length
            ? state.selectedNoteIds
            : state.activeNoteId
              ? [state.activeNoteId]
              : []);
        if (
          !targets.length ||
          state.navigation.type === 'trash' ||
          state.noteList.isCreating
        )
          return false;
        const currentGeneration = generation;
        set((current) => ({
          noteList: { ...current.noteList, isCreating: true, errorCode: null },
        }));
        try {
          if (!(await get().flushDrafts())) return false;
          let copy: NoteProjection | undefined;
          for (const id of targets) {
            const source = await api.notes.list({ id, limit: 1 });
            if (currentGeneration !== generation) return false;
            if (!source.ok) {
              reportFailure(source.error.code);
              break;
            }
            const note = source.data[0];
            if (!note) continue;
            const result = await api.notes.create({
              title: duplicateTitle(note.title),
              body: note.body,
              ...(note.metadata ? { metadata: note.metadata } : {}),
            });
            if (currentGeneration !== generation) return false;
            if (!result.ok) {
              reportFailure(result.error.code);
              break;
            }
            copy = result.data;
          }
          if (!copy) return false;
          const opened = copy;
          requestId += 1;
          set((current) => {
            const notes = mergeNote(
              current.searchQuery ? [] : current.noteList.notes,
              opened,
            );
            return {
              ...selectDocument(current, opened.id, notes),
              searchQuery: '',
              selectedNoteIds: [],
              noteList: {
                ...current.noteList,
                notes,
                status: 'ready',
                errorCode: null,
              },
            };
          });
          await refreshNotes();
          return true;
        } catch {
          if (currentGeneration === generation) reportFailure('unavailable');
          return false;
        } finally {
          if (currentGeneration === generation)
            set((current) => ({
              noteList: { ...current.noteList, isCreating: false },
            }));
        }
      },
      updateDraft(changes) {
        set((state) => {
          if (!state.document.noteId) return state;
          const document = { ...state.document, ...changes };
          const confirmed = state.noteList.notes.find(
            ({ id }) => id === document.noteId,
          );
          return {
            document: {
              ...document,
              isDirty:
                !confirmed ||
                document.title !== confirmed.title ||
                document.body !== confirmed.body ||
                JSON.stringify(document.metadata) !==
                  JSON.stringify(confirmed?.metadata ?? defaultNoteMetadata) ||
                document.isPinned !== confirmed?.isPinned,
            },
          };
        });
      },
      toggleTask(snapshot, offset, checked) {
        if (
          get().navigation.type === 'trash' ||
          get().document.body !== snapshot
        )
          return;
        const body = updateTaskMarker(snapshot, offset, checked);
        if (body !== null) get().updateDraft({ body });
      },
    };
  });
  store.subscribe((state, previous) => {
    const id = state.document.noteId;
    if (!id || id === previous.document.noteId || id === historyTarget) return;
    historyRequest++;
    historyTarget = null;
    const { ids, index } = state.noteHistory;
    if (ids[index] === id) return;
    const next = [...ids.slice(0, index + 1), id].slice(-100);
    store.setState({ noteHistory: { ids: next, index: next.length - 1 } });
  });
  return store;
}

export type WorkspaceStoreApi = ReturnType<typeof createWorkspaceStore>;
