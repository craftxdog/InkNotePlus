// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GithubSettings } from '../../src/renderer/components/ai-settings';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

function mount(api = createApi().api) {
  render(
    <WorkspaceProvider store={createWorkspaceStore(api)}>
      <GithubSettings />
    </WorkspaceProvider>,
  );
  return api;
}

it('connects GitHub with a device code and shows the account, like Inkdrop', async () => {
  const { api } = createApi();
  let approve: () => void = () => {};
  api.github.connect = vi.fn(async () =>
    success({
      status: 'pending' as const,
      userCode: 'ABCD-1234',
      verificationUri: 'https://github.com/login/device',
    }),
  );
  api.github.connectWait = vi.fn(
    () =>
      new Promise<Awaited<ReturnType<typeof api.github.connectWait>>>(
        (resolve) => {
          approve = () =>
            resolve(
              success({ status: 'connected' as const, login: 'octocat' }),
            );
        },
      ),
  );
  mount(api);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Conectar con GitHub' }),
  );
  expect(await screen.findByText('ABCD-1234')).toBeTruthy();
  approve();
  expect(await screen.findByText(/Conectado como @octocat/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desconectar' })).toBeTruthy();
});

it('shows the connected account and disconnects', async () => {
  const { api } = createApi();
  api.github.status = async () => success(true);
  api.github.account = async () => success('octocat');
  api.github.clearToken = vi.fn(async () => success(false));
  mount(api);
  fireEvent.click(await screen.findByRole('button', { name: 'Desconectar' }));
  await waitFor(() => expect(api.github.clearToken).toHaveBeenCalled());
  expect(
    await screen.findByRole('button', { name: 'Conectar con GitHub' }),
  ).toBeTruthy();
});

it('explains when this build has no OAuth App and keeps the personal token', async () => {
  mount();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Conectar con GitHub' }),
  );
  expect((await screen.findByRole('alert')).textContent).toMatch(
    /token personal/,
  );
  expect(screen.getByLabelText('Token personal de GitHub')).toBeTruthy();
});
