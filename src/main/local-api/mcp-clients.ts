import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { McpClient } from '../../shared/local-api';

export interface McpLaunch {
  command: string;
  args: string[];
}

const serverName = 'inknote';

// Clients that keep their servers under `mcpServers` in a JSON file.
export function mcpClientConfigPath(
  client: McpClient,
  platform: NodeJS.Platform,
  folders: { home: string; appData: string },
) {
  const { join } = platform === 'win32' ? path.win32 : path.posix;
  switch (client) {
    case 'claude-desktop':
      return claudeDesktopConfigPath(platform, folders);
    case 'cursor':
      return join(folders.home, '.cursor', 'mcp.json');
    case 'windsurf':
      return join(folders.home, '.codeium', 'windsurf', 'mcp_config.json');
    case 'gemini-cli':
      return join(folders.home, '.gemini', 'settings.json');
  }
}

// Where Claude Desktop keeps its MCP servers.
// https://modelcontextprotocol.io/quickstart/user
function claudeDesktopConfigPath(
  platform: NodeJS.Platform,
  { home, appData }: { home: string; appData: string },
) {
  if (platform === 'win32')
    return path.win32.join(appData, 'Claude', 'claude_desktop_config.json');
  if (platform === 'darwin')
    return path.posix.join(
      home,
      'Library',
      'Application Support',
      'Claude',
      'claude_desktop_config.json',
    );
  return path.posix.join(
    home,
    '.config',
    'Claude',
    'claude_desktop_config.json',
  );
}

// The command a client runs to reach InkNote over stdio. The packaged app is
// its own executable; in development Electron needs the app folder first.
export function mcpLaunchCommand({
  packaged,
  execPath,
  appPath,
}: {
  packaged: boolean;
  execPath: string;
  appPath: string;
}): McpLaunch {
  return packaged
    ? { command: execPath, args: ['--mcp-stdio'] }
    : { command: execPath, args: [appPath, '--mcp-stdio'] };
}

type ClientConfig = Record<string, unknown> & {
  mcpServers?: Record<string, unknown>;
};

async function readConfig(file: string): Promise<ClientConfig | null> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    const value = JSON.parse(text) as unknown;
    if (value && typeof value === 'object' && !Array.isArray(value))
      return value as ClientConfig;
  } catch {
    // Reported below: a file we cannot read is never overwritten.
  }
  throw new Error('invalid_config');
}

// Writes through a temporary file so the client never reads a half-written one.
async function writeConfig(file: string, value: ClientConfig) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.inknote-tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, file);
}

// Adds or replaces only InkNote's entry. The entry holds no password: the
// bridge reads it from the system keychain each time it runs.
export async function connectMcpClient(file: string, launch: McpLaunch) {
  const config = (await readConfig(file)) ?? {};
  await writeConfig(file, {
    ...config,
    mcpServers: { ...config.mcpServers, [serverName]: launch },
  });
}

export async function disconnectMcpClient(file: string) {
  const config = await readConfig(file);
  if (!config?.mcpServers || !(serverName in config.mcpServers)) return;
  const { [serverName]: _removed, ...servers } = config.mcpServers;
  await writeConfig(file, { ...config, mcpServers: servers });
}

export async function isMcpClientConnected(file: string) {
  try {
    const config = await readConfig(file);
    return !!config?.mcpServers && serverName in config.mcpServers;
  } catch {
    return false;
  }
}
