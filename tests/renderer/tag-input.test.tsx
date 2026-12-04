// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../src/renderer/app';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { emptyLibrary } from '../../src/shared/library';
import { defaultNoteMetadata } from '../../src/shared/note-metadata';
import { success } from '../../src/shared/ipc';
import { createApi, firstNote } from '../support/renderer-api';

afterEach(cleanup);

async function openNote() {
  const { api } = createApi({
    list: async () =>
      success([
        {
          ...firstNote,
          metadata: { ...defaultNoteMetadata, tags: ['API'] },
        },
      ]),
  });
  api.library.get = async () =>
    success({
      ...emptyLibrary,
      tags: ['API', 'Code', 'Daily', 'ruby', 'todo'].map((name) => ({
        name,
        count: 1,
      })),
    });
  const store = createWorkspaceStore(api);
  render(<App store={store} />);
  const input = await screen.findByRole('combobox', {
    name: 'Añadir etiqueta',
  });
  return { store, input };
}
const options = () =>
  screen.queryAllByRole('option').map((option) => option.textContent);
const tags = (store: ReturnType<typeof createWorkspaceStore>) =>
  store.getState().document.metadata.tags;

it('lists the existing tags on focus, without those already on the note', async () => {
  const { input } = await openNote();
  fireEvent.focus(input);
  await waitFor(() =>
    expect(options()).toEqual(['Code', 'Daily', 'ruby', 'todo']),
  );
  expect(input.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(options()).toEqual([]);
});

it('filters while typing, prefix matches first, and adds the chosen tag', async () => {
  const { store, input } = await openNote();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'o' } });
  // "todo" and "Code" contain "o"; none starts with it. Then a new tag.
  await waitFor(() =>
    expect(options()).toEqual(['Code', 'todo', 'Crear etiqueta «o»']),
  );
  fireEvent.change(input, { target: { value: 'd' } });
  await waitFor(() =>
    expect(options()).toEqual(['Daily', 'Code', 'todo', 'Crear etiqueta «d»']),
  );
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(tags(store)).toEqual(['API', 'Daily']);
  expect((input as HTMLInputElement).value).toBe('');
});

it('moves through suggestions with the arrow keys and picks with the mouse', async () => {
  const { store, input } = await openNote();
  fireEvent.focus(input);
  await waitFor(() => expect(options()).toHaveLength(4));
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  const active = input.getAttribute('aria-activedescendant');
  expect(document.getElementById(active!)?.textContent).toBe('ruby');
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(tags(store)).toEqual(['API', 'ruby']);
  fireEvent.focus(input);
  fireEvent.mouseDown(await screen.findByRole('option', { name: 'todo' }));
  expect(tags(store)).toEqual(['API', 'ruby', 'todo']);
});

it('creates a tag that does not exist yet', async () => {
  const { store, input } = await openNote();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'proyecto' } });
  await waitFor(() => expect(options()).toEqual(['Crear etiqueta «proyecto»']));
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(tags(store)).toEqual(['API', 'proyecto']);
});

it('reuses the existing spelling when the typed text differs only in case', async () => {
  const { store, input } = await openNote();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'daily' } });
  await waitFor(() => expect(options()).toEqual(['Daily']));
  fireEvent.keyDown(input, { key: ',' });
  expect(tags(store)).toEqual(['API', 'Daily']);
});

it('reopens the list when the focused field is clicked after closing it', async () => {
  const { input } = await openNote();
  fireEvent.focus(input);
  await waitFor(() => expect(options()).toHaveLength(4));
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(options()).toEqual([]);
  fireEvent.click(input);
  expect(options()).toHaveLength(4);
});

it('discards the typed text when Escape closes the list', async () => {
  const { store, input } = await openNote();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'co' } });
  await waitFor(() => expect(options()).toContain('Code'));
  fireEvent.keyDown(input, { key: 'Escape' });
  expect((input as HTMLInputElement).value).toBe('');
  fireEvent.blur(input);
  expect(tags(store)).toEqual(['API']);
});
