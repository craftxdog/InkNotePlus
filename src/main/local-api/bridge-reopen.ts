import { execFile } from 'node:child_process';
import path from 'node:path';
import type { App } from 'electron';

type BridgeApp = {
  on(event: 'activate', listener: () => void): unknown;
} & Pick<App, 'isPackaged' | 'dock'>;

/** `/Applications/InkNote.app` for the executable inside that bundle. */
export function macBundlePath(execPath: string) {
  const bundle = path.posix.resolve(execPath, '../../..');
  return bundle.endsWith('.app') ? bundle : null;
}

// macOS knows apps by their bundle, so while a client keeps the windowless
// bridge open, clicking InkNote only «activates» the bridge and nothing shows.
// The bridge then starts the app itself. If the app is already open, its
// instance lock brings that window forward and closes the extra process.
export function openAppFromBridge(
  app: BridgeApp,
  {
    platform = process.platform,
    execPath = process.execPath,
    open = (bundle: string) =>
      void execFile('/usr/bin/open', ['-n', bundle], () => {}),
  } = {},
) {
  const bundle = macBundlePath(execPath);
  if (platform !== 'darwin' || !app.isPackaged || !bundle) return;
  app.on('activate', () => {
    open(bundle);
    // Activating a hidden process gives it a Dock icon of its own.
    app.dock?.hide();
  });
}
