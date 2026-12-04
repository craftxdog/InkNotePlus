import { describe, expect, it } from 'vitest';

import {
  Configuration,
  type ConfigStorage,
} from '../../src/application/config';
import {
  coreConfig,
  coreConfigDefinitions,
} from '../../src/application/core-config';
import {
  createMainWindowOptions,
  nativePluginsEnabled,
} from '../../src/main/window-options';

class MemoryConfigStorage implements ConfigStorage {
  read(): Record<string, unknown> {
    return {};
  }

  write(): void {}
}

function createConfiguration(): Configuration {
  const config = new Configuration(new MemoryConfigStorage());
  for (const definition of coreConfigDefinitions) {
    config.register(definition);
  }

  return config;
}

describe('main window options', () => {
  it('creates a resizable, secure shell with its configured dimensions', () => {
    const options = createMainWindowOptions({
      configuration: createConfiguration(),
      isDevelopment: false,
      preloadPath: '/app/preload.cjs',
      iconPath: '/app/icon.png',
    });

    expect(options).toMatchObject({
      height: 800,
      minHeight: 480,
      minWidth: 640,
      resizable: true,
      show: false,
      backgroundColor: '#ffffff',
      icon: '/app/icon.png',
      width: 1_280,
      webPreferences: {
        allowRunningInsecureContent: false,
        contextIsolation: true,
        devTools: false,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        nodeIntegrationInWorker: false,
        preload: '/app/preload.cjs',
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
      },
    });
  });

  it('clamps configured initial dimensions to their safe minimums', () => {
    const configuration = createConfiguration();
    configuration.set(coreConfig.window.minimumWidth, 700);
    configuration.set(coreConfig.window.minimumHeight, 520);
    configuration.set(coreConfig.window.initialWidth, 640);
    configuration.set(coreConfig.window.initialHeight, 480);
    configuration.set(coreConfig.window.background, '#002b36');

    const options = createMainWindowOptions({
      configuration,
      isDevelopment: true,
      preloadPath: '/app/preload.cjs',
      iconPath: '/app/icon.png',
    });

    expect(options.width).toBe(700);
    expect(options.height).toBe(520);
    expect(options.backgroundColor).toBe('#002b36');
    expect(options.webPreferences?.devTools).toBe(true);
  });
});

describe('main window with plugins', () => {
  it('stays isolated while no plugin is enabled', () => {
    expect(nativePluginsEnabled(createConfiguration())).toBe(false);
  });

  it('gives the window Node, like Inkdrop, while a plugin is enabled', () => {
    const configuration = createConfiguration();
    configuration.set(coreConfig.appearance, {
      ...configuration.get(coreConfig.appearance),
      enabledPlugins: ['vim'],
    });
    expect(nativePluginsEnabled(configuration)).toBe(true);
    const options = createMainWindowOptions({
      configuration,
      isDevelopment: false,
      preloadPath: '/app/preload.cjs',
      iconPath: '/app/icon.png',
      allowPlugins: true,
    });
    // Note windows never run plugins, so they keep their isolation.
    expect(
      createMainWindowOptions({
        configuration,
        isDevelopment: false,
        preloadPath: '/app/preload.cjs',
        iconPath: '/app/icon.png',
      }).webPreferences,
    ).toMatchObject({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    });
    expect(options.webPreferences).toMatchObject({
      contextIsolation: false,
      sandbox: false,
      nodeIntegration: true,
      // Frames and workers stay without Node.
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      webviewTag: false,
    });
  });
});
