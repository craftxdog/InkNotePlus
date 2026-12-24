import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import {
  macBundlePath,
  openAppFromBridge,
} from '../../src/main/local-api/bridge-reopen';

const execPath = '/Applications/InkNote.app/Contents/MacOS/InkNote';
const fakeApp = (isPackaged = true) =>
  Object.assign(new EventEmitter(), {
    isPackaged,
    dock: { hide: vi.fn() } as never as Electron.Dock,
  });

it('opens the real app when macOS activates the windowless bridge', () => {
  const app = fakeApp();
  const open = vi.fn();
  openAppFromBridge(app, { platform: 'darwin', execPath, open });
  expect(open).not.toHaveBeenCalled();
  app.emit('activate');
  expect(open).toHaveBeenCalledExactlyOnceWith('/Applications/InkNote.app');
  expect(app.dock.hide).toHaveBeenCalledTimes(1);
});

it('does nothing on other systems or in development', () => {
  const open = vi.fn();
  for (const [app, platform] of [
    [fakeApp(), 'linux'],
    [fakeApp(false), 'darwin'],
  ] as const) {
    openAppFromBridge(app, { platform, execPath, open });
    app.emit('activate');
  }
  expect(open).not.toHaveBeenCalled();
  expect(macBundlePath('/usr/bin/inknote')).toBeNull();
});
