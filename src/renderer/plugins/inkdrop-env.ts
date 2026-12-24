import type { InkNoteApi } from '../../preload/api';
import { resolveShortcutCommand } from '../../shared/keybindings';
import { executeShortcut } from '../shortcuts';
import type { WorkspaceStoreApi } from '../state/workspace-store';
import type { EditorRegistry } from './editor-registry';
import { Disposable } from './event-kit';
import type { createMarkdownRenderer } from './markdown-renderer';
import { useCallback, useMemo, useState } from 'react';
import {
  UiRegistry,
  uiLayouts,
  type UiLayout,
} from '../extensions/ui-registry';
import { inkdropComponents } from './inkdrop-components';
import { linkFormatsConfig } from '../editor/link-paste-menu';
import { noteListComponents } from './note-list-components';
import { createPluginBroker, toDoc } from './plugin-broker';

type Handler = (event: CommandEvent) => unknown;
// Inkdrop 6 also takes `{ didDispatch, hiddenInCommandPalette }`.
type CommandSpec =
  | Handler
  | { didDispatch: Handler; hiddenInCommandPalette?: boolean };
type ComponentClass = ((props: never) => unknown) & {
  displayName?: string;
  name: string;
};
interface NoteQuery {
  limit?: number;
  skip?: number;
}
const maxQueryNotes = 5000;
const strip = (prefix: string, value: unknown) =>
  typeof value === 'string' ? value.replace(prefix, '') : '';
type Target = EventTarget | string;
interface Registration {
  plugin: string;
  target: Target;
  handler: Handler;
}
export interface CommandEvent {
  type: string;
  target: Element;
  currentTarget: Target;
  detail: unknown;
  abortKeyBinding(): void;
  stopPropagation(): void;
  stopImmediatePropagation(): void;
  preventDefault(): void;
}
interface ConfigSchema {
  [key: string]: { default?: unknown } | undefined;
}

const storageKey = 'inknote.plugin-config';
const editorActions = {
  editingNote: {
    update: (payload: Record<string, unknown>) => ({
      type: 'editingNote/update',
      payload,
    }),
  },
  editor: {
    change: (payload: unknown) => ({ type: 'editor/change', payload }),
  },
  // Inkdrop 6 plugins such as code-fold add CodeMirror extensions this way.
  mde: {
    addExtension: (extension: unknown) => ({
      type: 'mde/addExtension',
      payload: extension,
    }),
    removeExtension: (extension: unknown) => ({
      type: 'mde/removeExtension',
      payload: extension,
    }),
  },
};

interface ContextMenuItem {
  label?: string;
  command?: string;
  type?: string;
  submenu?: ContextMenuItem[];
  created?: (this: ContextMenuItem, event: Event | null) => void;
}
export interface PluginMenuAction {
  label: string;
  run: () => void;
}

/**
 * The `inkdrop` environment that Inkdrop 6 plugins use, built on InkNote's own
 * store, editor and preview. Each plugin gets an environment bound to its name
 * (for notices and the command palette) over shared registries.
 * https://developers.inkdrop.app/
 */
export function createInkdropHost(options: {
  store: WorkspaceStoreApi;
  api: Pick<InkNoteApi, 'notes' | 'library' | 'setWindowOpacity'>;
  editors: EditorRegistry;
  renderer: ReturnType<typeof createMarkdownRenderer>;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  ui?: UiRegistry;
}) {
  const { store, editors, renderer } = options;
  const ui = options.ui ?? new UiRegistry();
  for (const [name, component] of Object.entries({
    ...inkdropComponents,
    ...noteListComponents,
  }))
    if (!ui.getComponentClass(name))
      ui.registerClass('core.inkdrop', name, component as never);
  const ownerOf = (plugin: string) => `plugin:${plugin}`;
  const commands = new Map<string, Registration[]>();
  const runners = new Map<string, () => void>();
  const defaults = new Map<string, unknown>();
  const observers = new Map<string, Set<(value: unknown) => void>>();
  const cleanups = new Set<() => void>();
  const menus = new Set<Record<string, ContextMenuItem[]>>();
  // The plugin being activated; registrations through the global `inkdrop`
  // are credited to it.
  let activating: string | null = null;

  const values = new Map<string, unknown>(
    (() => {
      try {
        const saved = options.storage?.getItem(storageKey);
        return saved
          ? (Object.entries(JSON.parse(saved)) as [string, unknown][])
          : [];
      } catch {
        return [];
      }
    })(),
  );
  const save = () => {
    try {
      options.storage?.setItem(
        storageKey,
        JSON.stringify(Object.fromEntries(values)),
      );
    } catch {
      // Settings stay for this session when storage is unavailable.
    }
  };

  const elementOf = (target: EventTarget | null | undefined) =>
    target instanceof Element
      ? target
      : (document.activeElement ?? document.body);
  const reaches = (target: Target, element: Element) =>
    typeof target === 'string'
      ? !!element.closest(target)
      : target === document ||
        target === window ||
        (target instanceof Node && target.contains(element));

  /** Runs a plugin command for an element; false when nothing handled it. */
  function run(name: string, target?: EventTarget | null, detail?: unknown) {
    const element = elementOf(target);
    let handled = false;
    // The innermost (most recent) registration runs first, as in Inkdrop.
    for (const entry of Array.from(commands.get(name) ?? []).reverse()) {
      if (!reaches(entry.target, element)) continue;
      let aborted = false;
      let stopped = false;
      const event: CommandEvent = {
        type: name,
        target: element,
        currentTarget: entry.target,
        detail,
        abortKeyBinding: () => void (aborted = true),
        stopPropagation: () => void (stopped = true),
        stopImmediatePropagation: () => void (stopped = true),
        preventDefault: () => {},
      };
      entry.handler(event);
      if (!aborted) handled = true;
      if (stopped) break;
    }
    return handled;
  }

  function addCommands(
    plugin: string,
    target: Target,
    names: string | Record<string, CommandSpec>,
    handler?: CommandSpec,
  ) {
    const map = typeof names === 'string' ? { [names]: handler! } : names;
    const added: Registration[] = [];
    const listed: string[] = [];
    for (const [name, spec] of Object.entries(map)) {
      const callback = typeof spec === 'function' ? spec : spec?.didDispatch;
      if (typeof callback !== 'function') continue;
      if (typeof spec === 'function' || !spec.hiddenInCommandPalette)
        listed.push(name);
      const entry = { plugin, target, handler: callback };
      commands.set(name, [...(commands.get(name) ?? []), entry]);
      added.push(entry);
    }
    if (!runners.has(plugin))
      runners.set(
        plugin,
        store
          .getState()
          .registerPluginRunner(plugin, (command, element) =>
            run(command, element),
          ),
      );
    if (listed.length) store.getState().addPluginCommands(plugin, listed);
    return new Disposable(() => {
      const gone: string[] = [];
      for (const [name] of Object.entries(map)) {
        const left = (commands.get(name) ?? []).filter(
          (entry) => !added.includes(entry),
        );
        if (left.length) commands.set(name, left);
        else {
          commands.delete(name);
          gone.push(name);
        }
      }
      store.getState().removePluginCommands(plugin, gone);
    });
  }

  function dispatch(target: Target, name: string, detail?: unknown) {
    const extension = (detail as { extension?: unknown } | undefined)
      ?.extension;
    if (name === 'editor:add-extension' && extension) {
      editors.addExtension(extension as never);
      return true;
    }
    if (name === 'editor:remove-extension' && extension) {
      editors.removeExtension(extension as never);
      return true;
    }
    const element =
      typeof target === 'string' ? document.querySelector(target) : target;
    if (commands.has(name)) return run(name, element, detail);
    if (navigationCommand(name, detail)) return true;
    // Otherwise an InkNote command, such as core:save-note.
    const command = resolveShortcutCommand(name);
    return command ? executeShortcut(store, command, element) : false;
  }

  /** The Inkdrop commands that move around the library. */
  function navigationCommand(name: string, detail: unknown) {
    const data = (detail ?? {}) as Record<string, unknown>;
    const state = store.getState();
    switch (name) {
      case 'core:open-note': {
        const id = strip('note:', data.noteId);
        if (id) state.selectNote(id);
        return !!id;
      }
      case 'core:note-list-show-all-notes':
        void state.navigate({ type: 'all' });
        return true;
      case 'core:note-list-show-notes-in-book': {
        const id = strip('book:', data.bookId);
        if (id) void state.navigate({ type: 'notebook', id });
        return !!id;
      }
      case 'core:filter-by-tag': {
        const tag = strip('tag:', data.tagId ?? data.tag);
        if (tag) void state.navigate({ type: 'tag', name: tag });
        return !!tag;
      }
      default:
        return false;
    }
  }

  /** Inkdrop's Redux state, as far as plugins read it. */
  function inkdropState() {
    const state = store.getState();
    const navigation = state.navigation;
    const bookId =
      navigation.type === 'notebook' ? `book:${navigation.id}` : undefined;
    const tagId =
      navigation.type === 'tag' ? `tag:${navigation.name}` : undefined;
    const note = state.document;
    return {
      books: {
        all: state.library.notebooks.map(({ id, name, parentId }) => ({
          _id: `book:${id}`,
          name,
          parentBookId: parentId ? `book:${parentId}` : null,
        })),
      },
      tags: {
        all: state.library.tags.map(({ name, color }) => ({
          _id: `tag:${name}`,
          name,
          color,
        })),
      },
      editingNote: note.noteId
        ? {
            _id: `note:${note.noteId}`,
            title: note.title,
            bookId: note.metadata.notebookId
              ? `book:${note.metadata.notebookId}`
              : null,
            tags: note.metadata.tags,
          }
        : null,
      queryContext: { mode: navigation.type, bookId, tagId },
      sidebar: { workspace: {} },
    };
  }

  /** Inkdrop's local database reads, paged over InkNote's notes API. */
  async function queryNotes(
    params: NoteQuery | undefined,
    filter: Record<string, unknown> = {},
  ) {
    const wanted = Math.min(
      Math.max(1, Number(params?.limit) || 50),
      maxQueryNotes,
    );
    const docs: ReturnType<typeof toDoc>[] = [];
    let offset = Math.max(0, Number(params?.skip) || 0);
    while (docs.length < wanted) {
      const limit = Math.min(100, wanted - docs.length);
      const page = await options.api.notes.list({ ...filter, limit, offset });
      if (!page.ok) throw new Error('No se pudieron leer las notas.');
      docs.push(...page.data.map(toDoc));
      if (page.data.length < limit) break;
      offset += limit;
    }
    // Inkdrop returns `{ docs }`; recent plugins read PouchDB-like `rows`.
    return {
      docs,
      rows: docs.map((doc) => ({ id: doc._id, key: doc._id, value: doc, doc })),
      totalRows: docs.length,
    };
  }

  const config = {
    get(key: string, fallback?: unknown) {
      if (values.has(key)) return values.get(key);
      if (key === 'editor.lineNumbers')
        return store.getState().preferences.lineNumbers;
      return defaults.has(key) ? defaults.get(key) : fallback;
    },
    set(key: string, value: unknown) {
      values.set(key, value);
      save();
      for (const observer of Array.from(observers.get(key) ?? []))
        observer(value);
    },
    unset(key: string) {
      values.delete(key);
      save();
      const value = config.get(key);
      for (const observer of Array.from(observers.get(key) ?? []))
        observer(value);
    },
    onDidChange(key: string, callback: (value: unknown) => void) {
      const set = observers.get(key) ?? new Set();
      set.add(callback);
      observers.set(key, set);
      return new Disposable(() => set.delete(callback));
    },
    observe(key: string, callback: (value: unknown) => void) {
      callback(config.get(key));
      return config.onDidChange(key, callback);
    },
  };

  const listen = (
    target: Window,
    type: string,
    callback: (event: Event) => void,
  ) => {
    target.addEventListener(type, callback);
    const cleanup = () => target.removeEventListener(type, callback);
    cleanups.add(cleanup);
    return new Disposable(() => {
      cleanup();
      cleanups.delete(cleanup);
    });
  };

  // Inkdrop orders a layout's own parts and the plugins' together. In InkNote
  // the editor and the preview are not layout components, so what a plugin
  // puts next to them becomes a side panel.
  function insertComponent(
    plugin: string,
    layout: string,
    name: string,
    reference: string,
    side: 'before' | 'after',
  ) {
    const target = layout === 'mde' ? 'mde-side' : layout;
    if (!uiLayouts.includes(target as UiLayout))
      throw new Error(`InkNote no tiene el layout «${layout}».`);
    return ui.addComponentToLayout(
      ownerOf(activating ?? plugin),
      target as UiLayout,
      name,
      { name: reference, side },
    );
  }

  const themes = {
    getActiveThemes: () => [
      {
        name: document.documentElement.dataset.theme ?? '',
        metadata: {
          themeAppearance: document.documentElement.style.colorScheme,
        },
      },
    ],
    onDidChangeActiveThemes(callback: () => void) {
      const observer = new MutationObserver(callback);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
      const cleanup = () => observer.disconnect();
      cleanups.add(cleanup);
      return new Disposable(() => {
        cleanup();
        cleanups.delete(cleanup);
      });
    },
  };

  function envFor(plugin: string) {
    const broker = createPluginBroker({ store, api: options.api, plugin });
    const db = {
      notes: {
        get: (id: string) => broker('notes.get', { id }),
        put: (doc: unknown) => broker('notes.put', { doc }),
        all: (query?: unknown) => broker('notes.all', query ?? {}),
      },
      books: { all: () => broker('books.all', {}) },
      tags: { all: () => broker('tags.all', {}) },
    };
    const localDb = {
      ...db,
      notes: {
        ...db.notes,
        all: (params?: NoteQuery) => queryNotes(params),
        findInBook: (book: string, params?: NoteQuery) =>
          queryNotes(params, { notebookId: strip('book:', book) }),
        findWithStatus: (status: string, params?: NoteQuery) =>
          queryNotes(params, {
            status: status === 'onHold' ? 'onhold' : status,
          }),
        findWithTag: (tag: string, params?: NoteQuery) =>
          queryNotes(params, { tag: strip('tag:', tag) }),
      },
    };
    const notify =
      (level: 'info' | 'success' | 'warning' | 'error') =>
      (message: unknown, extra?: { detail?: unknown }) =>
        store.getState().addPluginNotice({
          plugin,
          level,
          message: String(message).slice(0, 500),
          detail:
            extra?.detail === undefined
              ? undefined
              : String(extra.detail).slice(0, 1000),
        });
    return {
      isInkNote: true,
      language: 'es',
      themes,
      commands: {
        add: (
          target: Target,
          names: string | Record<string, Handler>,
          handler?: Handler,
        ) => addCommands(activating ?? plugin, target, names, handler),
        dispatch,
      },
      config,
      contextMenu: {
        add(items: Record<string, ContextMenuItem[]>) {
          menus.add(items);
          return new Disposable(() => void menus.delete(items));
        },
      },
      notifications: {
        addInfo: notify('info'),
        addSuccess: notify('success'),
        addWarning: notify('warning'),
        addError: notify('error'),
      },
      getActiveEditor: () => editors.active(),
      onEditorLoad: (callback: (view: unknown) => void) =>
        new Disposable(editors.onLoad(callback)),
      onEditorUnload: (callback: (view: unknown) => void) =>
        new Disposable(editors.onUnload(callback)),
      ensureEditorLoaded(callback: (view: unknown) => void) {
        const view = editors.active();
        if (view) {
          callback(view);
          return new Disposable();
        }
        const stop = editors.onLoad((loaded) => {
          stop();
          callback(loaded);
        });
        return new Disposable(stop);
      },
      components: {
        registerClass(component: ComponentClass, name?: string) {
          const owner = ownerOf(activating ?? plugin);
          const key = name ?? component.displayName ?? component.name;
          return ui.registerClass(owner, key, component as never);
        },
        deleteClass(component: ComponentClass, name?: string) {
          ui.deleteClass(
            ownerOf(activating ?? plugin),
            name ?? component.displayName ?? component.name,
          );
        },
        getComponentClass: (name: string) => ui.getComponentClass(name),
        get classes() {
          return ui.classes();
        },
      },
      layouts: {
        addComponentToLayout(layout: string, name: string) {
          if (!uiLayouts.includes(layout as UiLayout))
            throw new Error(`InkNote no tiene el layout «${layout}».`);
          return ui.addComponentToLayout(
            ownerOf(activating ?? plugin),
            layout as UiLayout,
            name,
          );
        },
        insertComponentToLayoutBefore: (
          layout: string,
          reference: string,
          name: string,
        ) => insertComponent(plugin, layout, name, reference, 'before'),
        insertComponentToLayoutAfter: (
          layout: string,
          reference: string,
          name: string,
        ) => insertComponent(plugin, layout, name, reference, 'after'),
        removeComponentFromLayout(layout: string, name: string) {
          const owner = ownerOf(activating ?? plugin);
          ui.removeComponentFromLayout(owner, layout as UiLayout, name);
          if (layout === 'mde')
            ui.removeComponentFromLayout(owner, 'mde-side', name);
        },
      },
      localDB: localDb,
      window: {
        async setOpacity(value: number) {
          const result = await options.api.setWindowOpacity(Number(value));
          if (!result.ok) throw new Error('No se pudo cambiar la opacidad.');
        },
        onFocus: (callback: (event: Event) => void) =>
          listen(window, 'focus', callback),
        onBlur: (callback: (event: Event) => void) =>
          listen(window, 'blur', callback),
      },
      // The parts of Inkdrop's Redux store that plugins use to edit a note.
      store: {
        dispatch(action: { type?: string; payload?: unknown }) {
          if (action?.type === 'mde/addExtension' && action.payload)
            editors.addExtension(action.payload as never);
          if (action?.type === 'mde/removeExtension' && action.payload)
            editors.removeExtension(action.payload as never);
          const title = (action?.payload as { title?: unknown } | undefined)
            ?.title;
          if (
            action?.type === 'editingNote/update' &&
            typeof title === 'string'
          )
            store.getState().updateDraft({ title });
          return action;
        },
        getState: inkdropState,
        subscribe: () => () => {},
      },
      markdownRenderer: renderer.markdownRenderer,
      main: { dataStore: { getLocalDB: () => localDb } },
    };
  }
  const global = envFor('plugin');

  return {
    envFor,
    run,
    /** The `inkdrop` module plugins `require`, and the global object. */
    module: () => ({
      ...global,
      actions: editorActions,
      editor: { linkFormatsConfig },
      useModal,
      useLocalConfigValue,
    }),
    registerDefaults(plugin: string, schema: unknown) {
      if (!schema || typeof schema !== 'object') return;
      for (const [key, entry] of Object.entries(schema as ConfigSchema))
        if (entry && 'default' in entry)
          defaults.set(`${plugin}.${key}`, entry.default);
    },
    /**
     * The plugin menu items for a right-click on an element, flattened
     * ("Parent › Child") so InkNote's own context menu can show them.
     */
    contextMenuFor(element: Element, event: Event | null = null) {
      const actions: PluginMenuAction[] = [];
      const collect = (items: ContextMenuItem[], prefix: string) => {
        for (const item of items) {
          if (!item || item.type === 'separator') continue;
          try {
            item.created?.call(item, event);
          } catch {
            // A broken item is left out; the rest of the menu still shows.
          }
          const label = prefix + String(item.label ?? '');
          if (item.submenu?.length) collect(item.submenu, `${label} › `);
          else if (item.command) {
            const command = item.command;
            actions.push({ label, run: () => void run(command, element) });
          }
        }
      };
      for (const map of Array.from(menus))
        for (const [selector, items] of Object.entries(map)) {
          let matches = false;
          try {
            matches = !!element.closest(selector);
          } catch {
            // An invalid selector matches nothing.
          }
          if (matches) collect(items, '');
        }
      return actions;
    },
    /** Removes what a stopped plugin left in the layouts. */
    disposePlugin(plugin: string) {
      ui.disposeOwner(ownerOf(plugin));
    },
    activating(plugin: string | null) {
      activating = plugin;
    },
    dispose() {
      for (const stop of runners.values()) stop();
      runners.clear();
      commands.clear();
      menus.clear();
      for (const cleanup of cleanups) cleanup();
      cleanups.clear();
    },
  };
}
export type InkdropHost = ReturnType<typeof createInkdropHost>;
export type InkdropEnv = ReturnType<InkdropHost['envFor']>;

/** Inkdrop's `useModal()`: the state a Dialog takes, plus show and close. */
function useModal() {
  const [visible, setVisible] = useState(false);
  const show = useCallback(() => setVisible(true), []);
  const close = useCallback(() => setVisible(false), []);
  const toggle = useCallback(() => setVisible((value) => !value), []);
  return useMemo(
    () => ({ state: { visible, onDismiss: close }, show, close, toggle }),
    [visible, show, close, toggle],
  );
}

/** Inkdrop's `useLocalConfigValue`; plugins use `core.theme` to re-render. */
function useLocalConfigValue(key: string) {
  const theme = useState(() => document.documentElement.dataset.theme ?? '')[0];
  return key === 'core.theme' ? theme : undefined;
}
