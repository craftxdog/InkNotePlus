// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PluginSettings } from '../../src/renderer/components/plugin-settings';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

function setup(
  installed: { ok: true; name: string } | { ok: false; message: string },
) {
  const { api } = createApi();
  let list = [] as { name: string; version: string; description: string }[];
  api.plugins.list = async () => success(list);
  api.plugins.browse = vi.fn(async () =>
    success([
      {
        name: 'vim',
        version: '3.2.3',
        description: 'Vim',
        downloads: 28319,
        dependencies: 0,
      },
      {
        name: 'math',
        version: '2.0.0',
        description: 'KaTeX',
        downloads: 24392,
        dependencies: 1,
      },
    ]),
  );
  api.plugins.installFromCatalog = vi.fn(async (name: string) => {
    if (installed.ok) list = [{ name, version: '3.2.3', description: 'Vim' }];
    return success(installed);
  });
  const store = createWorkspaceStore(api);
  render(
    <WorkspaceProvider store={store}>
      <PluginSettings view="install" />
    </WorkspaceProvider>,
  );
  return { api, store };
}

it('installs a plugin from the Inkdrop catalog and turns it on', async () => {
  const { api, store } = setup({ ok: true, name: 'vim' });
  const row = await screen.findByRole('listitem', { name: 'vim' });
  expect(row.textContent).toMatch(/28[.,]319 descargas/);
  expect(
    (await screen.findByRole('listitem', { name: 'math' })).textContent,
  ).toMatch(/instala 1 paquete de npm/);
  fireEvent.click(screen.getByRole('button', { name: 'Instalar vim' }));
  await waitFor(() =>
    expect(store.getState().preferences.enabledPlugins).toEqual(['vim']),
  );
  expect(api.plugins.installFromCatalog).toHaveBeenCalledWith('vim');
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Instalar vim' }).textContent,
    ).toBe('Instalado'),
  );
});

it('explains why a catalog plugin could not be installed', async () => {
  setup({ ok: false, message: 'Ninguna versión de katex cumple «^9».' });
  fireEvent.click(await screen.findByRole('button', { name: 'Instalar math' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Ninguna versión de katex cumple «^9».',
  );
});

it('warns that plugins run with full access, like Inkdrop', () => {
  const { api } = createApi();
  api.plugins.list = async () => success([]);
  render(
    <WorkspaceProvider store={createWorkspaceStore(api)}>
      <PluginSettings />
    </WorkspaceProvider>,
  );
  expect(
    screen.getByText(/acceso completo a tus archivos y a la red/),
  ).toBeTruthy();
});

it('paginates the whole catalog and offers updates', async () => {
  const { api } = createApi();
  api.plugins.list = async () =>
    success([{ name: 'plugin-01', version: '1.9.0', description: '' }]);
  api.plugins.browse = async () =>
    success(
      Array.from({ length: 10 }, (_, index) => ({
        name: `plugin-${String(index + 1).padStart(2, '0')}`,
        version: '1.10.0',
        description: '',
        downloads: 100 - index,
        dependencies: 0,
      })),
    );
  api.plugins.installFromCatalog = vi.fn(async (name: string) =>
    success({ ok: true as const, name }),
  );
  const store = createWorkspaceStore(api);
  render(
    <WorkspaceProvider store={store}>
      <PluginSettings view="install" />
    </WorkspaceProvider>,
  );
  await screen.findByText('1–8 de 10 plugins');
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  await screen.findByText('9–10 de 10 plugins');
  expect(screen.getByRole('listitem', { name: 'plugin-10' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Actualizar plugin-01' }),
  );
  await screen.findByRole('button', { name: 'Recargar' });
  // Updating a plugin that was off leaves it off.
  expect(store.getState().preferences.enabledPlugins).toEqual([]);
});
