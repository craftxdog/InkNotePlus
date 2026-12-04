// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IntegrationSettings } from '../../src/renderer/components/integration-settings';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import type { ClaudeDesktopAction } from '../../src/shared/local-api';
import { createApi } from '../support/renderer-api';

const copied: string[] = [];
beforeEach(() => {
  copied.length = 0;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  });
});
afterEach(cleanup);

const launch = {
  command: '/Applications/InkNote.app/Contents/MacOS/InkNote',
  args: ['--mcp-stdio'],
};

function setup(error?: 'invalid_config') {
  const { api } = createApi();
  let connected = false;
  const calls: ClaudeDesktopAction[] = [];
  api.localApi.status = async () =>
    success({
      enabled: true,
      running: true,
      port: 19840,
      username: 'inknote',
      password: 'secret-password',
      persisted: true,
      error: null,
    });
  api.localApi.claudeDesktop = async (action) => {
    calls.push(action);
    if (error && action === 'connect')
      return { ok: false, error: { code: error } };
    if (action !== 'status') connected = action === 'connect';
    return {
      ok: true,
      data: { connected, path: '/Users/a/Claude/config.json', launch },
    };
  };
  render(
    <WorkspaceProvider store={createWorkspaceStore(api)}>
      <IntegrationSettings />
    </WorkspaceProvider>,
  );
  return { calls };
}

it('connects and disconnects Claude Desktop in one click', async () => {
  const { calls } = setup();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Conectar con Claude Desktop' }),
  );
  await screen.findByText(/Reinicia Claude Desktop/);
  expect(screen.getByText('Conectado')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Desconectar Claude Desktop' }),
  );
  await screen.findByRole('button', { name: 'Conectar con Claude Desktop' });
  expect(calls).toEqual(['status', 'connect', 'disconnect']);
});

it('explains when the Claude Desktop configuration cannot be read', async () => {
  setup('invalid_config');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Conectar con Claude Desktop' }),
  );
  expect((await screen.findByRole('alert')).textContent).toMatch(
    /configuración de Claude Desktop/,
  );
});

it('copies stdio configurations for other clients without the password', async () => {
  setup();
  for (const name of [
    'Copiar comando para Claude Code',
    'Copiar configuración para Cursor y Windsurf',
    'Copiar configuración para VS Code',
  ])
    fireEvent.click(await screen.findByRole('button', { name }));
  await waitFor(() => expect(copied).toHaveLength(3));
  expect(copied[0]).toBe(
    'claude mcp add --scope user inknote -- "/Applications/InkNote.app/Contents/MacOS/InkNote" --mcp-stdio',
  );
  expect(JSON.parse(copied[1])).toEqual({ mcpServers: { inknote: launch } });
  expect(JSON.parse(copied[2])).toEqual({
    servers: { inknote: { type: 'stdio', ...launch } },
  });
  for (const text of copied) expect(text).not.toContain('secret-password');
});

it('offers nothing to connect while the local server is off', async () => {
  const { api } = createApi();
  const claudeDesktop = vi.fn(api.localApi.claudeDesktop);
  api.localApi.claudeDesktop = claudeDesktop;
  render(
    <WorkspaceProvider store={createWorkspaceStore(api)}>
      <IntegrationSettings />
    </WorkspaceProvider>,
  );
  await waitFor(() => expect(claudeDesktop).not.toHaveBeenCalled());
  expect(
    screen.queryByRole('button', { name: 'Conectar con Claude Desktop' }),
  ).toBeNull();
});
