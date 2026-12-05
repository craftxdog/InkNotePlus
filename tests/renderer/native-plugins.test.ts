// @vitest-environment jsdom
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEditorRegistry } from '../../src/renderer/plugins/editor-registry';
import { createInkdropHost } from '../../src/renderer/plugins/inkdrop-env';
import { createMarkdownRenderer } from '../../src/renderer/plugins/markdown-renderer';
import {
  hostModules,
  installHostModules,
  startNativePlugin,
} from '../../src/renderer/plugins/native-plugins';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { createApi } from '../support/renderer-api';

const nodeRequire = createRequire(import.meta.url);
let root = '';
let uninstall = () => {};
let host: ReturnType<typeof createInkdropHost>;
let store: ReturnType<typeof createWorkspaceStore>;
let editors: ReturnType<typeof createEditorRegistry>;

function writePlugin(files: Record<string, string>) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
}

beforeEach(() => {
  document.head.innerHTML = '';
  root = mkdtempSync(path.join(tmpdir(), 'inknote-native-plugin-'));
  store = createWorkspaceStore(createApi().api);
  editors = createEditorRegistry();
  host = createInkdropHost({
    store,
    api: createApi().api,
    editors,
    renderer: createMarkdownRenderer(),
    storage: null,
  });
  uninstall = installHostModules(nodeRequire, hostModules(host));
  writePlugin({
    'package.json': JSON.stringify({ name: 'fixture', main: './lib/index' }),
    'node_modules/own-dep/index.js':
      'module.exports = { greet: () => "hola" };',
    'lib/index.js': `
      const { actions } = require('inkdrop');
      const { CompositeDisposable } = require('event-kit');
      const { StateField } = require('@codemirror/state');
      const { greet } = require('own-dep');
      const field = StateField.define({ create: () => 0, update: (v) => v });
      let subscriptions = null;
      module.exports = {
        config: { mode: { type: 'string', default: 'auto' } },
        activate(env) {
          globalThis.fixtureLog.push(['activate', greet(), typeof actions.editingNote.update, env.config.get('fixture.mode')]);
          subscriptions = new CompositeDisposable();
          subscriptions.add(env.commands.add(document.body, { 'fixture:run': () => {} }));
          env.commands.dispatch(document.body, 'editor:add-extension', { extension: field });
        },
        deactivate() {
          globalThis.fixtureLog.push(['deactivate']);
          subscriptions.dispose();
        },
      };
    `,
  });
  (globalThis as { fixtureLog?: unknown[] }).fixtureLog = [];
});
afterEach(() => {
  uninstall();
  host.dispose();
  rmSync(root, { recursive: true, force: true });
});

const bundle = () => ({
  name: 'fixture',
  root,
  main: 'lib/index.js',
  styles: ['.fixture { color: red; }'],
  keymap: [],
  configSchema: {},
});
const log = () =>
  (globalThis as unknown as { fixtureLog: unknown[] }).fixtureLog;

it('runs an Inkdrop plugin from its folder with host modules and its own dependencies', async () => {
  const add = vi.spyOn(editors, 'addExtension');
  const running = await startNativePlugin(bundle(), host, nodeRequire, 'nonce');
  expect(log()).toEqual([['activate', 'hola', 'function', 'auto']]);
  expect(store.getState().pluginCommands).toEqual([
    { plugin: 'fixture', name: 'fixture:run' },
  ]);
  expect(add).toHaveBeenCalledTimes(1);
  const style = document.querySelector<HTMLStyleElement>(
    'style[data-plugin="fixture"]',
  );
  expect(style?.textContent).toBe('.fixture { color: red; }');
  expect(style?.nonce).toBe('nonce');

  running.stop();
  expect(log()).toEqual([
    ['activate', 'hola', 'function', 'auto'],
    ['deactivate'],
  ]);
  expect(store.getState().pluginCommands).toEqual([]);
  expect(document.querySelector('style[data-plugin="fixture"]')).toBeNull();
});

it('loads the plugin fresh when it is started again', async () => {
  (await startNativePlugin(bundle(), host, nodeRequire, 'n')).stop();
  writeFileSync(
    path.join(root, 'lib/index.js'),
    'module.exports = { activate() { globalThis.fixtureLog.push(["v2"]); } };',
  );
  await startNativePlugin(bundle(), host, nodeRequire, 'n');
  expect(log().at(-1)).toEqual(['v2']);
});

it('reports a plugin that fails to activate without leaving its styles', async () => {
  writeFileSync(
    path.join(root, 'lib/index.js'),
    'module.exports = { activate() { throw new Error("roto"); } };',
  );
  await expect(
    startNativePlugin(bundle(), host, nodeRequire, 'n'),
  ).rejects.toThrow('roto');
  expect(document.querySelector('style[data-plugin="fixture"]')).toBeNull();
});

it('hands plugins the host React, as Inkdrop does', async () => {
  const { hostModules } =
    await import('../../src/renderer/plugins/native-plugins');
  const modules = hostModules({ module: () => ({}) } as never);
  const react = await import('react');
  expect(modules.react).toBe(react.default ?? react);
  expect(modules['react/jsx-runtime']).toBeTruthy();
  expect(modules['react-dom']).toBeTruthy();
});

it("takes setting defaults from package.json's configSchema, as transparency needs", async () => {
  const running = await startNativePlugin(
    {
      ...bundle(),
      configSchema: { windowOpacity: { type: 'number', default: 85 } },
    },
    host,
    nodeRequire,
    null,
  );
  expect(host.envFor('fixture').config.get('fixture.windowOpacity')).toBe(85);
  running.stop();
});
