import type { BrowserWindowConstructorOptions } from 'electron';

import type { Configuration } from '../application/config';
import { coreConfig } from '../application/core-config';

export interface CreateMainWindowOptionsInput {
  readonly configuration: Configuration;
  readonly isDevelopment: boolean;
  readonly preloadPath: string;
  readonly iconPath: string;
  /** Only the main window runs plugins; note windows stay isolated. */
  readonly allowPlugins?: boolean;
}

// Inkdrop plugins run in the window with Node (require, files, network), as
// in Inkdrop. The window only drops its isolation while a plugin is enabled;
// switching between the two needs a restart.
export function nativePluginsEnabled(configuration: Configuration) {
  return configuration.get(coreConfig.appearance).enabledPlugins.length > 0;
}

export function createMainWindowOptions({
  configuration,
  isDevelopment,
  preloadPath,
  iconPath,
  allowPlugins = false,
}: CreateMainWindowOptionsInput): BrowserWindowConstructorOptions {
  const minWidth = configuration.get(coreConfig.window.minimumWidth);
  const native = allowPlugins && nativePluginsEnabled(configuration);
  const minHeight = configuration.get(coreConfig.window.minimumHeight);

  return {
    width: Math.max(
      configuration.get(coreConfig.window.initialWidth),
      minWidth,
    ),
    height: Math.max(
      configuration.get(coreConfig.window.initialHeight),
      minHeight,
    ),
    minWidth,
    minHeight,
    resizable: true,
    show: false,
    backgroundColor: configuration.get(coreConfig.window.background),
    icon: iconPath,
    ...(process.platform === 'darwin'
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: !native,
      sandbox: !native,
      nodeIntegration: native,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      devTools:
        isDevelopment ||
        configuration.get(coreConfig.appearance).developmentMode,
    },
  };
}
