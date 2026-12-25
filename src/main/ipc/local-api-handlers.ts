import type { IpcMain, WebContents } from 'electron';
import { failure, success } from '../../shared/ipc';
import {
  mcpClientInputSchema,
  LOCAL_API_CHANNELS,
  type McpClientInput,
  type McpClientResult,
  type LocalApiStatus,
} from '../../shared/local-api';
import { isTrustedIpcEvent } from './note-handlers';

export function registerLocalApiHandlers(options: {
  ipc: Pick<IpcMain, 'handle' | 'removeHandler'>;
  getMainWebContents: () => WebContents | null;
  status: () => LocalApiStatus;
  regenerate: () => Promise<void>;
  restart: () => void;
  mcpClient: (action: McpClientInput) => Promise<{
    connected: boolean;
    path: string;
    launch: { command: string; args: string[] };
  }>;
}) {
  options.ipc.handle(LOCAL_API_CHANNELS.status, (event) =>
    isTrustedIpcEvent(event, options.getMainWebContents())
      ? success(options.status())
      : failure('unavailable'),
  );
  options.ipc.handle(LOCAL_API_CHANNELS.regenerate, async (event) => {
    if (!isTrustedIpcEvent(event, options.getMainWebContents()))
      return failure('unavailable');
    await options.regenerate();
    return success(options.status());
  });
  options.ipc.handle(LOCAL_API_CHANNELS.restart, (event) => {
    if (!isTrustedIpcEvent(event, options.getMainWebContents()))
      return failure('unavailable');
    options.restart();
    return success(true);
  });
  options.ipc.handle(
    LOCAL_API_CHANNELS.mcpClient,
    async (event, input: unknown): Promise<McpClientResult> => {
      const action = mcpClientInputSchema.safeParse(input);
      if (
        !action.success ||
        !isTrustedIpcEvent(event, options.getMainWebContents())
      )
        return { ok: false, error: { code: 'unavailable' } };
      try {
        return { ok: true, data: await options.mcpClient(action.data) };
      } catch (error) {
        return {
          ok: false,
          error: {
            code:
              (error as Error).message === 'invalid_config'
                ? 'invalid_config'
                : 'unavailable',
          },
        };
      }
    },
  );
  return {
    dispose() {
      options.ipc.removeHandler(LOCAL_API_CHANNELS.status);
      options.ipc.removeHandler(LOCAL_API_CHANNELS.regenerate);
      options.ipc.removeHandler(LOCAL_API_CHANNELS.restart);
      options.ipc.removeHandler(LOCAL_API_CHANNELS.mcpClient);
    },
  };
}
