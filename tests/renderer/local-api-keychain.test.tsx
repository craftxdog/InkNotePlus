// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { IntegrationSettings } from '../../src/renderer/components/integration-settings';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import type { LocalApiStatus } from '../../src/shared/local-api';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

function setup(error: LocalApiStatus['error']) {
  const { api } = createApi();
  api.localApi.status = async () =>
    success({
      enabled: true,
      running: false,
      port: 19840,
      username: 'inknote',
      password: null,
      persisted: true,
      error,
    });
  const restart = vi.fn(api.localApi.restart);
  api.localApi.restart = restart;
  render(
    <WorkspaceProvider store={createWorkspaceStore(api)}>
      <IntegrationSettings />
    </WorkspaceProvider>,
  );
  return restart;
}

it('offers to restart InkNote when the keychain failed', async () => {
  const restart = setup('keychain');
  expect((await screen.findByRole('alert')).textContent).toMatch(/llavero/);
  fireEvent.click(screen.getByRole('button', { name: 'Reiniciar InkNote' }));
  await waitFor(() => expect(restart).toHaveBeenCalledOnce());
});

it('does not offer a restart for other errors', async () => {
  setup('port_in_use');
  await screen.findByRole('alert');
  expect(
    screen.queryByRole('button', { name: 'Reiniciar InkNote' }),
  ).toBeNull();
});
