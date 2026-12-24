import path from 'node:path';
import type { App } from 'electron';

export const developmentName = 'InkNote Dev';

type ProfileApp = Pick<
  App,
  'isPackaged' | 'getPath' | 'setPath' | 'setName'
> & {
  commandLine: Pick<App['commandLine'], 'hasSwitch'>;
};

// `pnpm start` keeps its own library, settings, plugins and instance lock, so
// it runs next to the installed app and never writes to the user's real notes.
// It must run before anything reads userData. An explicit --user-data-dir wins.
export function separateDevelopmentProfile(app: ProfileApp) {
  if (app.isPackaged || app.commandLine.hasSwitch('user-data-dir'))
    return false;
  app.setName(developmentName);
  app.setPath('userData', path.join(app.getPath('appData'), 'inknote-dev'));
  return true;
}
