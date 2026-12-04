// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { createInkdropHost } from '../../src/renderer/plugins/inkdrop-env';
import { createEditorRegistry } from '../../src/renderer/plugins/editor-registry';
import { createMarkdownRenderer } from '../../src/renderer/plugins/markdown-renderer';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { createApi } from '../support/renderer-api';

let host: ReturnType<typeof createInkdropHost>;
let store: ReturnType<typeof createWorkspaceStore>;
let editors: ReturnType<typeof createEditorRegistry>;
let renderer: ReturnType<typeof createMarkdownRenderer>;
beforeEach(() => {
  document.body.innerHTML =
    '<div class="cm-editor"><div class="cm-scroller"><textarea></textarea></div></div><input id="other">';
  store = createWorkspaceStore(createApi().api);
  editors = createEditorRegistry();
  renderer = createMarkdownRenderer();
  host = createInkdropHost({
    store,
    api: createApi().api,
    editors,
    renderer,
    storage: null,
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
