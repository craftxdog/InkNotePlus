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
      <PluginSettings />
    </WorkspaceProvider>,
  );
  return { api, store };
}

it('installs a plugin from the Inkdrop catalog and turns it on', async () => {
  const { api, store } = setup({ ok: true, name: 'vim' });
  fireEvent.click(screen.getByRole('button', { name: 'Explorar catálogo' }));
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
  expect(
    await screen.findByRole('checkbox', { name: 'Activar vim' }),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Instalar vim' }).textContent).toBe(
    'Instalado',
  );
});

it('explains why a catalog plugin could not be installed', async () => {
  setup({ ok: false, message: 'Ninguna versión de katex cumple «^9».' });
  fireEvent.click(screen.getByRole('button', { name: 'Explorar catálogo' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Instalar math' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Ninguna versión de katex cumple «^9».',
  );
});

it('warns that plugins run with full access, like Inkdrop', () => {
  setup({ ok: true, name: 'vim' });
  expect(
    screen.getByText(/acceso completo a tus archivos y a la red/),
  ).toBeTruthy();
});
