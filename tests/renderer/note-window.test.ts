// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  noteWindowNotebook,
  noteWindowTarget,
} from '../../src/renderer/state/note-window';
import { waitFor } from '@testing-library/react';
import { success, type CreateNoteInput } from '../../src/shared/ipc';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { executeShortcut } from '../../src/renderer/shortcuts';
import { createApi, firstNote } from '../support/renderer-api';
import {
  shortcutCommands,
  shortcutConflict,
  shortcutFor,
} from '../../src/shared/keybindings';

const id = '11111111-1111-4111-8111-111111111111';

describe('noteWindowTarget', () => {
  it.each([
    ['', null],
    ['?noteWindow=new', 'new'],
    [`?noteWindow=${id}`, id],
    ['?noteWindow=../../x', null],
  ])('%s', (search, expected) =>
    expect(noteWindowTarget(search)).toBe(expected),
  );
});

describe('note window store', () => {
  it('starts without the library panels', () => {
    const store = createWorkspaceStore(createApi().api, undefined, 'new');
    expect(store.getState().noteWindow).toBe('new');
    expect(store.getState().mainLayout.distractionFreeEnabled).toBe(true);
  });

  it('keeps the main window layout unchanged', () => {
    const store = createWorkspaceStore(createApi().api);
    expect(store.getState().noteWindow).toBeNull();
    expect(store.getState().mainLayout.distractionFreeEnabled).toBe(false);
  });
});

describe('open note in a window', () => {
  const command = shortcutCommands.find(
    (item) => item.id === 'core:open-note-in-window',
  )!;

  it('leaves Cmd/Ctrl+Shift+N to a new note in a window, as Inkdrop v6', () => {
    expect(shortcutFor(command, [], true)).toBe('');
  });

  it('opens the active note', () => {
    const { api } = createApi();
    const open = vi.fn(async () => ({ ok: true as const, data: true }));
    api.openNoteWindow = open;
    const store = createWorkspaceStore(api);
    store.setState({ activeNoteId: firstNote.id });
    expect(executeShortcut(store, command.id, null)).toBe(true);
    expect(open).toHaveBeenCalledWith(firstNote.id);
  });

  it('does nothing without an open note', () => {
    const store = createWorkspaceStore(createApi().api);
    expect(executeShortcut(store, command.id, null)).toBe(false);
  });
});

describe('new note in a separate window, like Inkdrop v6', () => {
  const command = shortcutCommands.find(
    (item) => item.id === 'core:new-note-in-separate-window',
  )!;

  it('reads the target notebook from the window address', () => {
    expect(noteWindowNotebook(`?noteWindow=new&notebook=${id}`)).toBe(id);
    expect(noteWindowNotebook('?noteWindow=new&notebook=../x')).toBeNull();
    expect(noteWindowNotebook('?noteWindow=new')).toBeNull();
  });

  it('uses Cmd/Ctrl+Shift+N without colliding', () => {
    expect(shortcutFor(command, [], true)).toBe('Mod-Shift-n');
    for (const mac of [true, false])
      expect(
        shortcutConflict(command.id, 'Mod-Shift-n', [], mac),
      ).toBeUndefined();
  });

  it('opens a window for a new note in the notebook being viewed', () => {
    const { api } = createApi();
    const open = vi.fn(async () => ({ ok: true as const, data: true }));
    api.openNoteWindow = open;
    const store = createWorkspaceStore(api);
    store.setState({ navigation: { type: 'notebook', id } });
    expect(executeShortcut(store, command.id, null)).toBe(true);
    expect(open).toHaveBeenCalledWith(null, { notebookId: id });
    store.setState({ navigation: { type: 'all' } });
    executeShortcut(store, command.id, null);
    expect(open).toHaveBeenLastCalledWith(null, { notebookId: null });
  });

  it('creates the note in that notebook inside the new window', async () => {
    const create = vi.fn(async (input: CreateNoteInput) =>
      success({ ...firstNote, ...input, id: 'n2', revision: 1 }),
    );
    const { api } = createApi({ create });
    const store = createWorkspaceStore(api, undefined, 'new', id);
    store.getState().connect();
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].metadata?.notebookId).toBe(id);
  });
});
