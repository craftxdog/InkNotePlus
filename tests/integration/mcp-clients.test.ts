import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  mcpClientConfigPath,
  connectMcpClient,
  disconnectMcpClient,
  isMcpClientConnected,
  mcpLaunchCommand,
} from '../../src/main/local-api/mcp-clients';

let root = '';
let config = '';
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'inknote-mcp-clients-'));
  config = path.join(root, 'Claude', 'claude_desktop_config.json');
});
afterEach(() => rm(root, { recursive: true, force: true }));

const launch = {
  command: '/Applications/InkNote.app/Contents/MacOS/InkNote',
  args: ['--mcp-stdio'],
};

describe('Claude Desktop connection', () => {
  it('finds the configuration file on each system', () => {
    expect(
      mcpClientConfigPath('claude-desktop', 'darwin', {
        home: '/Users/a',
        appData: '',
      }),
    ).toBe(
      '/Users/a/Library/Application Support/Claude/claude_desktop_config.json',
    );
    expect(
      mcpClientConfigPath('claude-desktop', 'win32', {
        home: 'C:\\Users\\a',
        appData: 'C:\\Users\\a\\AppData\\Roaming',
      }),
    ).toBe(
      'C:\\Users\\a\\AppData\\Roaming\\Claude\\claude_desktop_config.json',
    );
    expect(
      mcpClientConfigPath('claude-desktop', 'linux', {
        home: '/home/a',
        appData: '',
      }),
    ).toBe('/home/a/.config/Claude/claude_desktop_config.json');
  });

  it('finds the configuration of the other clients', () => {
    const folders = { home: '/home/a', appData: '' };
    expect(mcpClientConfigPath('cursor', 'linux', folders)).toBe(
      '/home/a/.cursor/mcp.json',
    );
    expect(mcpClientConfigPath('windsurf', 'darwin', folders)).toBe(
      '/home/a/.codeium/windsurf/mcp_config.json',
    );
    expect(
      mcpClientConfigPath('gemini-cli', 'win32', {
        home: 'C:\\Users\\a',
        appData: '',
      }),
    ).toBe('C:\\Users\\a\\.gemini\\settings.json');
  });

  it('launches the packaged app directly, and Electron with the app path in development', () => {
    expect(
      mcpLaunchCommand({
        packaged: true,
        execPath: launch.command,
        appPath: '/ignored',
      }),
    ).toEqual(launch);
    expect(
      mcpLaunchCommand({
        packaged: false,
        execPath: '/repo/node_modules/electron/dist/Electron',
        appPath: '/repo',
      }),
    ).toEqual({
      command: '/repo/node_modules/electron/dist/Electron',
      args: ['/repo', '--mcp-stdio'],
    });
  });

  it('creates the file, adds InkNote without a password and keeps other servers', async () => {
    expect(await isMcpClientConnected(config)).toBe(false);
    await connectMcpClient(config, launch);
    expect(JSON.parse(await readFile(config, 'utf8'))).toEqual({
      mcpServers: { inknote: launch },
    });
    await writeFile(
      config,
      JSON.stringify({
        theme: 'dark',
        mcpServers: {
          other: { command: 'other' },
          inknote: { command: 'old' },
        },
      }),
    );
    await connectMcpClient(config, launch);
    const saved = JSON.parse(await readFile(config, 'utf8'));
    expect(saved).toEqual({
      theme: 'dark',
      mcpServers: { other: { command: 'other' }, inknote: launch },
    });
    expect(JSON.stringify(saved)).not.toMatch(/password|authorization/i);
    expect(await isMcpClientConnected(config)).toBe(true);
  });

  it('disconnects by removing only the InkNote entry', async () => {
    await mkdir(path.dirname(config), { recursive: true });
    await writeFile(
      config,
      JSON.stringify({
        mcpServers: { other: { command: 'x' }, inknote: launch },
      }),
    );
    await disconnectMcpClient(config);
    expect(JSON.parse(await readFile(config, 'utf8'))).toEqual({
      mcpServers: { other: { command: 'x' } },
    });
    expect(await isMcpClientConnected(config)).toBe(false);
    // Disconnecting without a file changes nothing.
    await rm(config);
    await disconnectMcpClient(config);
  });

  it('never overwrites a configuration file it cannot read as JSON', async () => {
    await mkdir(path.dirname(config), { recursive: true });
    await writeFile(config, '{ broken');
    await expect(connectMcpClient(config, launch)).rejects.toThrow(
      'invalid_config',
    );
    expect(await readFile(config, 'utf8')).toBe('{ broken');
  });
});
