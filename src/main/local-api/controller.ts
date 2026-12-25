import type { LocalApiStatus } from '../../shared/local-api';
import { KeychainUnavailableError } from './credentials';

interface ApiServer {
  listen(port: number): Promise<number>;
  close(): Promise<void>;
}
interface Settings {
  enabled: boolean;
  port: number;
}

export const localApiUsername = 'inknote';

const credentialsError = (cause: unknown) =>
  cause instanceof KeychainUnavailableError ? 'keychain' : 'failed';

export function createLocalApiController(options: {
  createServer: (password: string) => ApiServer;
  credentials: {
    password(): string;
    regenerate(): string;
    persisted(): boolean;
  };
  onChange: (status: LocalApiStatus) => void;
}) {
  let server: ApiServer | null = null;
  let settings: Settings = { enabled: false, port: 0 };
  let password: string | null = null;
  let error: LocalApiStatus['error'] = null;
  let queue: Promise<unknown> = Promise.resolve();

  const status = (): LocalApiStatus => ({
    enabled: settings.enabled,
    running: server !== null,
    port: settings.port,
    username: localApiUsername,
    password: settings.enabled ? password : null,
    // Checking the keychain can block startup, so it waits until the server is on.
    persisted:
      settings.enabled && password !== null
        ? options.credentials.persisted()
        : true,
    error,
  });

  async function stop() {
    const current = server;
    server = null;
    await current?.close();
  }
  async function start() {
    error = null;
    password = null;
    // Reading the password can open the system keychain, so it waits for opt-in.
    if (!settings.enabled) return;
    try {
      password = options.credentials.password();
    } catch (cause) {
      error = credentialsError(cause);
      return;
    }
    const next = options.createServer(password);
    try {
      await next.listen(settings.port);
      server = next;
    } catch (cause) {
      error =
        (cause as NodeJS.ErrnoException).code === 'EADDRINUSE'
          ? 'port_in_use'
          : 'failed';
    }
  }
  // Starting and stopping share a port, so each change waits for the previous one.
  const enqueue = (task: () => Promise<void>) => {
    const run = queue.then(task).then(() => options.onChange(status()));
    queue = run.catch(() => {});
    return run;
  };

  return {
    status,
    apply: (next: Settings) =>
      enqueue(async () => {
        const same =
          next.enabled === settings.enabled && next.port === settings.port;
        if (same && (server || !next.enabled)) {
          // A failed password change does not affect the running server.
          error = null;
          return;
        }
        settings = next;
        await stop();
        await start();
      }),
    regenerate: () =>
      enqueue(async () => {
        try {
          options.credentials.regenerate();
        } catch (cause) {
          // The server keeps running with the current password.
          error = credentialsError(cause);
          return;
        }
        await stop();
        await start();
      }),
    dispose: () => {
      settings = { ...settings, enabled: false };
      queue = queue.then(stop);
      return queue as Promise<void>;
    },
  };
}
