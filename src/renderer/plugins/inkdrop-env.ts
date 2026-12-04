import type { InkNoteApi } from '../../preload/api';
import { resolveShortcutCommand } from '../../shared/keybindings';
import { executeShortcut } from '../shortcuts';
import type { WorkspaceStoreApi } from '../state/workspace-store';
import type { EditorRegistry } from './editor-registry';
import { Disposable } from './event-kit';
import type { createMarkdownRenderer } from './markdown-renderer';
import { createPluginBroker } from './plugin-broker';

type Handler = (event: CommandEvent) => unknown;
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
  api: Pick<InkNoteApi, 'notes' | 'library'>;
  editors: EditorRegistry;
  renderer: ReturnType<typeof createMarkdownRenderer>;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
}) {
  const { store, editors, renderer } = options;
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
    names: string | Record<string, Handler>,
    handler?: Handler,
  ) {
    const map = typeof names === 'string' ? { [names]: handler! } : names;
    const added: Registration[] = [];
    for (const [name, callback] of Object.entries(map)) {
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
    store.getState().addPluginCommands(plugin, Object.keys(map));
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
    // Otherwise an InkNote command, such as core:save-note.
    const command = resolveShortcutCommand(name);
    return command ? executeShortcut(store, command, element) : false;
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
      window: {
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
        getState: () => ({}),
        subscribe: () => () => {},
      },
      markdownRenderer: renderer.markdownRenderer,
      main: { dataStore: { getLocalDB: () => db } },
    };
  }
  const global = envFor('plugin');

  return {
    envFor,
    run,
    /** The `inkdrop` module plugins `require`, and the global object. */
    module: () => ({ ...global, actions: editorActions }),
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
