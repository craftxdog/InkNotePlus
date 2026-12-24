// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app';
import { syncSummary } from '../../src/renderer/components/sync-footer';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import type { SyncStatus } from '../../src/shared/sync';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

const synced: SyncStatus = {
  configured: true,
  persisted: true,
  connection: null,
  state: 'idle',
  error: null,
  lastSyncAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  lastResult: null,
};

function open() {
  const { api } = createApi({ list: async () => success([]) });
  const listeners = new Set<(status: SyncStatus) => void>();
  api.sync.status = async () => success(synced);
  api.sync.onChange = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const store = createWorkspaceStore(api);
  render(<App store={store} />);
  const publish = (status: SyncStatus) =>
    act(() => listeners.forEach((listener) => listener(status)));
  return { store, publish };
}

it('says where the library lives and opens its settings', async () => {
  const { publish } = open();
  await screen.findByText('Sincronizado · hace 5 minutos');
  publish({ ...synced, state: 'error', error: 'unreachable' });
  fireEvent.click(await screen.findByText('No se pudo sincronizar'));
  expect(
    screen
      .getByRole('tab', { name: 'Sincronización' })
      .getAttribute('aria-selected'),
  ).toBe('true');
  expect(syncSummary({ ...synced, configured: false }).text).toBe(
    'Solo en este equipo',
  );
  expect(syncSummary(null).tone).toBe('local');
});

it('explains why a list is empty and offers what helps', async () => {
  const { store } = open();
  await screen.findByRole('heading', { name: 'No hay notas en esta vista' });
  await act(() => store.getState().navigate({ type: 'trash' }));
  await screen.findByRole('heading', { name: 'La papelera está vacía' });
  expect(screen.queryByRole('button', { name: 'Crear una nota' })).toBeNull();
  await act(() => store.getState().navigate({ type: 'all' }));
  await act(() => store.getState().setSearchQuery('nada'));
  await screen.findByText('Ninguna nota coincide con «nada».');
  fireEvent.click(screen.getByRole('button', { name: 'Quitar el filtro' }));
  await vi.waitFor(() => expect(store.getState().searchQuery).toBe(''));
});

it('starts a note or a search from the empty editor', async () => {
  const { store } = open();
  const title = await screen.findByRole('heading', {
    name: 'Tu espacio de escritura',
  });
  const empty = within(title.closest<HTMLElement>('.empty-state')!);
  fireEvent.click(empty.getByRole('button', { name: 'Buscar o ir a…' }));
  expect(store.getState().commandPaletteOpen).toBe(true);
  const create = vi.fn(async () => {});
  act(() => store.setState({ createNote: create as never }));
  fireEvent.click(empty.getByRole('button', { name: 'Nueva nota' }));
  expect(create).toHaveBeenCalledTimes(1);
});
