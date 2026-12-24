// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { foldGutter } from '@codemirror/language';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app';
import { hostModules } from '../../src/renderer/plugins/native-plugins';
import { editorRegistry } from '../../src/renderer/plugins/editor-registry';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import type { Preferences } from '../../src/shared/preferences';
import { success } from '../../src/shared/ipc';
import { createApi, firstNote } from '../support/renderer-api';

afterEach(cleanup);

async function openEditor(body: string, preferences: Partial<Preferences>) {
  const { api } = createApi({
    list: async () => success([{ ...firstNote, body }]),
  });
  const store = createWorkspaceStore(api);
  await store.getState().updatePreferences(preferences);
  render(<App store={store} />);
  const content = await screen.findByRole('textbox', {
    name: 'Contenido Markdown de la nota',
  });
  const view = EditorView.findFromDOM(content as HTMLElement)!;
  act(() => view.focus());
  return { store, view };
}

it.each([
  { showToolbar: false, toolbarPlacement: 'fixed' },
  { showToolbar: false, toolbarPlacement: 'floating' },
  { showToolbar: true, toolbarPlacement: 'floating' },
] as const)('formats the selection from a floating bar: %o', async (bar) => {
  const { view } = await openEditor('hola mundo', bar);
  act(() => view.dispatch({ selection: { anchor: 0, head: 4 } }));
  await screen.findByRole('toolbar', { name: 'Formato de la selección' });
});

it('keeps only the fixed bar when it is visible', async () => {
  const { view } = await openEditor('hola mundo', {
    showToolbar: true,
    toolbarPlacement: 'fixed',
  });
  act(() => view.dispatch({ selection: { anchor: 0, head: 4 } }));
  expect(
    screen.queryByRole('toolbar', { name: 'Formato de la selección' }),
  ).toBeNull();
});

it('resizes an image without the bar over the editor', async () => {
  const { view } = await openEditor('![foto](https://example.com/a.png)', {
    showToolbar: false,
  });
  act(() => view.dispatch({ selection: { anchor: 4 } }));
  await screen.findByRole('toolbar', { name: 'Tamaño de imagen' });
  fireEvent.click(screen.getByRole('button', { name: '50%' }));
  await vi.waitFor(() =>
    expect(view.state.doc.toString()).toBe(
      '![foto width:50%](https://example.com/a.png)',
    ),
  );
});

it('draws one column of fold arrows with a plugin that adds its own', async () => {
  const modules = hostModules({ module: () => ({}) } as never);
  const language = modules['@codemirror/language'] as {
    foldGutter: typeof foldGutter;
  };
  const extension = language.foldGutter();
  await openEditor('# Uno\n\ntexto', {});
  act(() => editorRegistry.addExtension(extension));
  expect(document.querySelectorAll('.cm-foldGutter')).toHaveLength(1);
  act(() => editorRegistry.removeExtension(extension));
});
