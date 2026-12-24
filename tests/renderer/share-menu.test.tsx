// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ShareMenu } from '../../src/renderer/components/share-menu';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { failure, success } from '../../src/shared/ipc';
import { createApi, firstNote } from '../support/renderer-api';

const copied: string[] = [];
beforeEach(() => {
  copied.length = 0;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  });
});
afterEach(cleanup);

function open(platform: 'darwin' | 'linux') {
  const { api } = createApi();
  const shareNote = vi.fn(api.transfer.shareNote);
  api.transfer.shareNote = shareNote;
  const store = createWorkspaceStore(api);
  store.setState((state) => ({
    platform,
    document: {
      ...state.document,
      noteId: firstNote.id,
      title: 'Plan',
      body: 'Texto',
    },
  }));
  render(
    <WorkspaceProvider store={store}>
      <ShareMenu disabled={false} />
    </WorkspaceProvider>,
  );
  return shareNote;
}
const press = (name: string) =>
  fireEvent.click(screen.getByText(name).closest('button')!);

it('shares through macOS without exporting a file', async () => {
  const shareNote = open('darwin');
  press('Compartir texto…');
  await waitFor(() =>
    expect(shareNote).toHaveBeenLastCalledWith({
      id: firstNote.id,
      as: 'text',
    }),
  );
  await waitFor(() =>
    expect(
      screen.getByText('Compartir como PDF…').closest('button'),
    ).toHaveProperty('disabled', false),
  );
  press('Compartir como PDF…');
  await waitFor(() =>
    expect(shareNote).toHaveBeenLastCalledWith({ id: firstNote.id, as: 'pdf' }),
  );
});

it('copies the note or its link on every system', async () => {
  const shareNote = open('linux');
  expect(screen.queryByText('Compartir texto…')).toBeNull();
  press('Copiar Markdown');
  await waitFor(() => expect(copied).toEqual(['# Plan\n\nTexto']));
  press('Copiar enlace a la nota');
  await waitFor(() =>
    expect(copied[1]).toBe(`[Plan](inknote://note/${firstNote.id})`),
  );
  shareNote.mockResolvedValue(failure('unavailable'));
  press('Copiar con formato');
  await screen.findByText('No se pudo completar');
  shareNote.mockResolvedValue(success(null));
  press('No se pudo completar');
  await screen.findByText('Copiar con formato');
});
