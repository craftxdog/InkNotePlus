// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SettingsDialog } from '../../src/renderer/components/settings-dialog';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

function setup() {
  const { api } = createApi();
  api.plugins.list = async () =>
    success([
      { name: 'vim', version: '3.2.3', description: 'Vim keybindings' },
      { name: 'mermaid', version: '1.0.0', description: 'Diagrams' },
    ]);
  api.plugins.browse = vi.fn(async () => success([]));
  api.plugins.remove = vi.fn(async () => success(true));
  const store = createWorkspaceStore(api);
  render(
    <WorkspaceProvider store={store}>
      <SettingsDialog />
    </WorkspaceProvider>,
  );
  return { api, store };
}

it('lists sections like Inkdrop, label first and icon after, with Plugins › Instalar nested', () => {
  setup();
  const tabs = screen.getAllByRole('tab');
  const plugins = screen.getByRole('tab', { name: 'Plugins' });
  const install = screen.getByRole('tab', { name: 'Instalar' });
  expect(tabs.indexOf(install)).toBe(tabs.indexOf(plugins) + 1);
  expect(install.dataset.level).toBe('2');
  expect(plugins.firstElementChild?.textContent).toBe('Plugins');
  expect(plugins.lastElementChild?.tagName.toLowerCase()).toBe('svg');
});

it('shows installed plugins as cards with a switch, a delete button and a filter', async () => {
  const { api, store } = setup();
  fireEvent.click(screen.getByRole('tab', { name: 'Plugins' }));
  expect(screen.getByRole('note').textContent).toMatch(/Los plugins añaden/);
  const vim = await screen.findByRole('article', { name: 'vim' });
  expect(within(vim).getByText('Vim keybindings')).toBeTruthy();
  expect(within(vim).getByText('v3.2.3')).toBeTruthy();
  fireEvent.click(within(vim).getByRole('switch', { name: 'Activar vim' }));
  await waitFor(() =>
    expect(store.getState().preferences.enabledPlugins).toEqual(['vim']),
  );
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filtrar plugins' }), {
    target: { value: 'merm' },
  });
  expect(screen.queryByRole('article', { name: 'vim' })).toBeNull();
  const mermaid = screen.getByRole('article', { name: 'mermaid' });
  fireEvent.click(
    within(mermaid).getByRole('button', { name: 'Eliminar mermaid' }),
  );
  expect(api.plugins.remove).toHaveBeenCalledWith('mermaid');
});

it('opens the catalog from Plugins › Instalar', async () => {
  const { api } = setup();
  fireEvent.click(screen.getByRole('tab', { name: 'Instalar' }));
  expect(
    await screen.findByRole('searchbox', { name: 'Buscar plugins' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Instalar desde una carpeta' }),
  ).toBeTruthy();
  await waitFor(() => expect(api.plugins.browse).toHaveBeenCalled());
});

it('moves through every section, nested ones included, with the arrow keys', () => {
  setup();
  const plugins = screen.getByRole('tab', { name: 'Plugins' });
  fireEvent.click(plugins);
  fireEvent.keyDown(plugins, { key: 'ArrowDown' });
  expect(
    screen.getByRole('tab', { name: 'Instalar' }).getAttribute('aria-selected'),
  ).toBe('true');
});
