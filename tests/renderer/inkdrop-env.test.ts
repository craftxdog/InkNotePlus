// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { createInkdropHost } from '../../src/renderer/plugins/inkdrop-env';
import { createEditorRegistry } from '../../src/renderer/plugins/editor-registry';
import { createMarkdownRenderer } from '../../src/renderer/plugins/markdown-renderer';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { createApi } from '../support/renderer-api';
import { act, renderHook } from '@testing-library/react';
import { UiRegistry } from '../../src/renderer/extensions/ui-registry';
import { success } from '../../src/shared/ipc';

let host: ReturnType<typeof createInkdropHost>;
let store: ReturnType<typeof createWorkspaceStore>;
let editors: ReturnType<typeof createEditorRegistry>;
let renderer: ReturnType<typeof createMarkdownRenderer>;
let ui: UiRegistry;
let api: ReturnType<typeof createApi>['api'];
beforeEach(() => {
  ui = new UiRegistry();
  document.body.innerHTML =
    '<div class="cm-editor"><div class="cm-scroller"><textarea></textarea></div></div><input id="other">';
  api = createApi().api;
  store = createWorkspaceStore(api);
  editors = createEditorRegistry();
  renderer = createMarkdownRenderer();
  host = createInkdropHost({
    store,
    api,
    editors,
    renderer,
    storage: null,
    ui,
  });
});
afterEach(() => host.dispose());

const textarea = () => document.querySelector('textarea')!;

describe('commands', () => {
  it('registers commands in both forms and lists them for the palette', () => {
    const env = host.envFor('todo-support');
    const run = vi.fn();
    const scoped = vi.fn();
    env.commands.add(document.body, { 'todo-support:mark': run });
    env.commands.add(
      document.querySelector('.cm-editor')!,
      'todo-support:scoped',
      scoped,
    );
    expect(
      store
        .getState()
        .pluginCommands.map((command) => command.name)
        .sort(),
    ).toEqual(['todo-support:mark', 'todo-support:scoped']);
    expect(
      store.getState().runPluginCommand('todo-support:mark', textarea()),
    ).toBe(true);
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        target: textarea(),
        type: 'todo-support:mark',
      }),
    );
    // A command bound to the editor does not run from another element.
    expect(
      host.run('todo-support:scoped', document.getElementById('other')),
    ).toBe(false);
    expect(host.run('todo-support:scoped', textarea())).toBe(true);
  });

  it('hands the key back when the handler aborts the key binding', () => {
    const env = host.envFor('todo-support');
    env.commands.add(document.body, {
      'todo-support:mark': (event: { abortKeyBinding(): void }) =>
        event.abortKeyBinding(),
    });
    expect(host.run('todo-support:mark', textarea())).toBe(false);
  });

  it('removes commands when their disposable is disposed', () => {
    const env = host.envFor('code-fold');
    const subscription = env.commands.add(
      document.body,
      'code-fold:fold',
      vi.fn(),
    );
    subscription.dispose();
    expect(store.getState().pluginCommands).toEqual([]);
    expect(host.run('code-fold:fold', textarea())).toBe(false);
  });

  it('adds and removes editor extensions through the editor commands', () => {
    const env = host.envFor('vim');
    const extension = { name: 'vim' };
    const add = vi.spyOn(editors, 'addExtension');
    const remove = vi.spyOn(editors, 'removeExtension');
    env.commands.dispatch(document.body, 'editor:add-extension', { extension });
    env.commands.dispatch(document.body, 'editor:remove-extension', {
      extension,
    });
    expect(add).toHaveBeenCalledWith(extension);
    expect(remove).toHaveBeenCalledWith(extension);
  });

  it('passes the command detail to plugin commands it dispatches', () => {
    const env = host.envFor('insert-date');
    const run = vi.fn();
    env.commands.add(document.body, { 'insert-date:run': run });
    env.commands.dispatch(textarea(), 'insert-date:run', { format: 'P' });
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { format: 'P' } }),
    );
  });
});

describe('config', () => {
  it('reads plugin defaults, explicit values and app settings, and observes changes', () => {
    host.registerDefaults('vim', {
      useSystemClipboard: { type: 'boolean', default: true },
    });
    const env = host.envFor('vim');
    expect(env.config.get('vim.useSystemClipboard')).toBe(true);
    expect(env.config.get('vim.missing', 5)).toBe(5);
    expect(env.config.get('editor.lineNumbers')).toBe(
      store.getState().preferences.lineNumbers,
    );
    const seen = vi.fn();
    const subscription = env.config.observe('vim.useSystemClipboard', seen);
    env.config.set('vim.useSystemClipboard', false);
    subscription.dispose();
    env.config.set('vim.useSystemClipboard', true);
    expect(seen.mock.calls).toEqual([[true], [false]]);
  });
});

describe('notifications, editor and store', () => {
  it('shows notices under the plugin name', () => {
    host.envFor('insert-date').notifications.addError('falló', {
      detail: 'formato',
    });
    expect(store.getState().pluginNotices).toEqual([
      expect.objectContaining({
        plugin: 'insert-date',
        level: 'error',
        message: 'falló',
        detail: 'formato',
      }),
    ]);
  });

  it('exposes the active editor and its load events', () => {
    const env = host.envFor('todo-support');
    const view = { dom: document.body } as unknown as EditorView;
    const loaded = vi.fn();
    const ensured = vi.fn();
    env.onEditorLoad(loaded);
    env.ensureEditorLoaded(ensured);
    expect(env.getActiveEditor()).toBeNull();
    editors.loaded(view);
    expect(env.getActiveEditor()).toBe(view);
    expect(loaded).toHaveBeenCalledWith(view);
    expect(ensured).toHaveBeenCalledTimes(1);
    env.ensureEditorLoaded(ensured);
    expect(ensured).toHaveBeenCalledTimes(2);
  });

  it('applies the editing-note title action Inkdrop plugins dispatch', () => {
    const env = host.envFor('insert-date');
    const inkdrop = host.module();
    const update = vi.spyOn(store.getState(), 'updateDraft');
    env.store.dispatch(inkdrop.actions.editingNote.update({ title: 'Hoy' }));
    env.store.dispatch(inkdrop.actions.editor.change(true));
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({ title: 'Hoy' });
  });

  it('shares the markdown renderer through the inkdrop module', () => {
    const plugin = () => () => {};
    host.module().markdownRenderer.remarkPlugins.push(plugin);
    expect(renderer.markdownRenderer.remarkPlugins).toEqual([plugin]);
  });
});

describe('actions.mde and contextMenu', () => {
  it('adds editor extensions through store actions, as code-fold does', () => {
    const { actions, store: inkStore } = host.module();
    const extension = { fold: true };
    inkStore.dispatch(actions.mde.addExtension(extension));
    const add = vi.spyOn(editors, 'removeExtension');
    inkStore.dispatch(actions.mde.removeExtension(extension));
    expect(add).toHaveBeenCalledWith(extension);
  });

  it('collects context menu items for the clicked element and runs their commands', () => {
    const env = host.envFor('insert-date');
    const run = vi.fn();
    env.commands.add(document.body, 'insert-date:run', run);
    const created = vi.fn(function (this: { submenu: unknown[] }) {
      this.submenu = [
        { label: 'Hoy', command: 'insert-date:run' },
        { type: 'separator' },
        { label: 'ISO', command: 'insert-date:run' },
      ];
    });
    const menu = env.contextMenu.add({
      '.cm-editor': [{ label: 'Insertar fecha', submenu: [], created }],
      '#other': [{ label: 'Solo en el input', command: 'x' }],
    });
    const items = host.contextMenuFor(textarea());
    expect(created).toHaveBeenCalled();
    expect(items.map((item) => item.label)).toEqual([
      'Insertar fecha › Hoy',
      'Insertar fecha › ISO',
    ]);
    items[0].run();
    expect(run).toHaveBeenCalledTimes(1);
    menu.dispose();
    expect(host.contextMenuFor(textarea())).toEqual([]);
  });
});

describe('components, layouts and the modal hook', () => {
  it('registers plugin components into layouts and removes them with the plugin', () => {
    const env = host.envFor('narrow-note');
    function NarrowNoteDialog() {
      return null;
    }
    const Toolbar = () => null;
    env.components.registerClass(NarrowNoteDialog);
    env.components.registerClass(Toolbar, 'TransparencyToolbarButton');
    env.layouts.addComponentToLayout('modal', 'NarrowNoteDialog');
    env.layouts.addComponentToLayout(
      'editor-toolbar',
      'TransparencyToolbarButton',
    );
    expect(ui.getLayout('modal').map((entry) => entry.component)).toEqual([
      NarrowNoteDialog,
    ]);
    env.layouts.removeComponentFromLayout('modal', 'NarrowNoteDialog');
    env.components.deleteClass(NarrowNoteDialog);
    expect(ui.getLayout('modal')).toEqual([]);
    expect(
      env.components.getComponentClass('NarrowNoteDialog'),
    ).toBeUndefined();
    host.disposePlugin('narrow-note');
    expect(ui.getLayout('editor-toolbar')).toEqual([]);
  });

  it('places plugin panels beside the editor, in the order they ask for', () => {
    const env = host.envFor('sidetoc');
    const Toc = () => null;
    const First = () => null;
    env.components.registerClass(Toc, 'SideTocPane');
    env.components.registerClass(First, 'FirstPane');
    env.layouts.insertComponentToLayoutAfter('mde', 'Editor', 'SideTocPane');
    env.layouts.insertComponentToLayoutBefore(
      'mde',
      'SideTocPane',
      'FirstPane',
    );
    const names = () => ui.getLayout('mde-side').map((entry) => entry.name);
    expect(names()).toEqual(['FirstPane', 'SideTocPane']);
    env.layouts.removeComponentFromLayout('mde', 'SideTocPane');
    expect(names()).toEqual(['FirstPane']);
  });

  it('tells plugins the active theme and the link format hook', async () => {
    const env = host.envFor('embed-x');
    document.documentElement.style.colorScheme = 'dark';
    expect(env.themes.getActiveThemes()[0].metadata.themeAppearance).toBe(
      'dark',
    );
    const changed = vi.fn();
    const listener = env.themes.onDidChangeActiveThemes(changed);
    document.documentElement.dataset.theme = 'otro';
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    listener.dispose();
    expect(
      host
        .module()
        .editor.linkFormatsConfig.of({ getInitialFormats: () => [] }),
    ).toBeTruthy();
  });

  it("offers Inkdrop's Dialog, Modal and Button classes", () => {
    const env = host.envFor('mermaid');
    expect(typeof env.components.getComponentClass('Modal')).toBe('function');
    expect(typeof env.components.getComponentClass('Button')).toBe('function');
    const { Dialog } = env.components.classes as Record<
      string,
      { Content?: unknown }
    >;
    expect(Dialog.Content).toBeTruthy();
  });

  it('shows and closes a modal with useModal', () => {
    const { useModal } = host.module();
    const { result } = renderHook(() => useModal());
    expect(result.current.state.visible).toBe(false);
    act(() => result.current.show());
    expect(result.current.state.visible).toBe(true);
    act(() => result.current.close());
    expect(result.current.state.visible).toBe(false);
  });
});

describe('Inkdrop store state, local DB and navigation commands', () => {
  beforeEach(() => {
    store.setState({
      library: {
        ...store.getState().library,
        notebooks: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Trabajo',
            parentId: null,
          },
        ] as never,
        tags: [{ name: 'Idea', color: null }] as never,
      },
    });
  });

  it('exposes books, tags and the current notebook like Inkdrop', () => {
    const state = host.module().store.getState() as {
      books: { all: { _id: string; name: string }[] };
      tags: { all: { _id: string; name: string }[] };
      queryContext: { bookId?: string };
    };
    expect(state.books.all).toEqual([
      expect.objectContaining({
        _id: 'book:11111111-1111-4111-8111-111111111111',
        name: 'Trabajo',
      }),
    ]);
    expect(state.tags.all).toEqual([
      expect.objectContaining({ _id: 'tag:Idea', name: 'Idea' }),
    ]);
    store.setState({
      navigation: {
        type: 'notebook',
        id: '11111111-1111-4111-8111-111111111111',
      },
    });
    expect(
      (host.module().store.getState() as typeof state).queryContext.bookId,
    ).toBe('book:11111111-1111-4111-8111-111111111111');
  });

  it('pages through notes for large queries and answers in both result shapes', async () => {
    const note = (index: number) => ({
      id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, '0')}`,
      title: `Nota ${index}`,
      body: '',
      revision: 1,
      isPinned: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    const list = vi.fn(async (input?: { limit?: number; offset?: number }) =>
      success(
        Array.from(
          {
            length: Math.max(
              0,
              Math.min(input?.limit ?? 50, 150 - (input?.offset ?? 0)),
            ),
          },
          (_, index) => note((input?.offset ?? 0) + index),
        ),
      ),
    );
    api.notes.list = list as never;
    const db = host.module().localDB as {
      notes: {
        all(params: unknown): Promise<{
          docs: { title: string }[];
          rows: { doc: { title: string } }[];
        }>;
        findWithStatus(status: string, params: unknown): Promise<unknown>;
        findInBook(bookId: string, params: unknown): Promise<unknown>;
      };
    };
    const result = await db.notes.all({ limit: 120 });
    expect(result.docs).toHaveLength(120);
    expect(result.rows[119].doc.title).toBe('Nota 119');
    expect(list).toHaveBeenCalledTimes(2);
    await db.notes.findWithStatus('completed', { limit: 5 });
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'completed', limit: 5 }),
    );
    await db.notes.findInBook('book:11111111-1111-4111-8111-111111111111', {
      limit: 5,
    });
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        notebookId: '11111111-1111-4111-8111-111111111111',
      }),
    );
  });

  it('runs the navigation commands Inkdrop plugins dispatch', async () => {
    const env = host.envFor('narrow-tag');
    const navigate = vi.spyOn(store.getState(), 'navigate');
    const select = vi.spyOn(store.getState(), 'selectNote');
    store.setState({ navigate, selectNote: select } as never);
    env.commands.dispatch(document.body, 'core:filter-by-tag', {
      tagId: 'tag:Idea',
    });
    expect(navigate).toHaveBeenLastCalledWith({ type: 'tag', name: 'Idea' });
    env.commands.dispatch(document.body, 'core:note-list-show-all-notes');
    expect(navigate).toHaveBeenLastCalledWith({ type: 'all' });
    env.commands.dispatch(document.body, 'core:note-list-show-notes-in-book', {
      bookId: 'book:11111111-1111-4111-8111-111111111111',
    });
    expect(navigate).toHaveBeenLastCalledWith({
      type: 'notebook',
      id: '11111111-1111-4111-8111-111111111111',
    });
    env.commands.dispatch(document.body, 'core:open-note', {
      noteId: 'note:aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
    });
    expect(select).toHaveBeenLastCalledWith(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
    );
  });

  it('accepts command objects with didDispatch and keeps hidden ones out of the palette', () => {
    const env = host.envFor('mermaid');
    const open = vi.fn();
    env.commands.add(document.body, {
      'mermaid:open-fullscreen': {
        hiddenInCommandPalette: true,
        didDispatch: open,
      },
    } as never);
    env.commands.dispatch(document.body, 'mermaid:open-fullscreen', {
      code: 'graph TD',
    });
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { code: 'graph TD' } }),
    );
    expect(store.getState().pluginCommands).toEqual([]);
  });

  it('changes the window opacity for the transparency plugin', async () => {
    const setOpacity = vi.fn(async () => success(true));
    api.setWindowOpacity = setOpacity;
    await host.envFor('transparency').window.setOpacity(0.85);
    expect(setOpacity).toHaveBeenCalledWith(0.85);
  });
});
