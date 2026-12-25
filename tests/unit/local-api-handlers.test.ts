import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { expect, it, vi } from 'vitest';
import { registerLocalApiHandlers } from '../../src/main/ipc/local-api-handlers';
import { LOCAL_API_CHANNELS } from '../../src/shared/local-api';

function setup() {
  const handlers = new Map<string, (event: IpcMainInvokeEvent) => unknown>();
  const frame = {};
  const contents = { mainFrame: frame } as unknown as WebContents;
  const restart = vi.fn();
  const registration = registerLocalApiHandlers({
    ipc: {
      handle: (channel: string, handler: never) =>
        handlers.set(channel, handler),
      removeHandler: (channel: string) => handlers.delete(channel),
    } as unknown as Pick<IpcMain, 'handle' | 'removeHandler'>,
    getMainWebContents: () => contents,
    status: vi.fn(),
    regenerate: vi.fn(),
    restart,
    mcpClient: vi.fn(),
  });
  const invokeRestart = (sender: unknown = contents) =>
    handlers.get(LOCAL_API_CHANNELS.restart)!({
      sender,
      senderFrame: frame,
    } as IpcMainInvokeEvent);
  return { handlers, invokeRestart, restart, registration };
}

it('restarts the app when the main window asks', () => {
  const { invokeRestart, restart } = setup();
  expect(invokeRestart()).toEqual({ ok: true, data: true });
  expect(restart).toHaveBeenCalledOnce();
});

it('ignores a restart from any other sender', () => {
  const { invokeRestart, restart } = setup();
  expect(invokeRestart({})).toMatchObject({ ok: false });
  expect(restart).not.toHaveBeenCalled();
});

it('removes every channel on dispose', () => {
  const { handlers, registration } = setup();
  registration.dispose();
  expect(handlers.size).toBe(0);
});
