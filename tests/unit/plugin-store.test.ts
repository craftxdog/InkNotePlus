import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createPluginStore,
  convertKeystroke,
} from '../../src/main/plugins/plugin-store';

const roots: string[] = [];
const temp = () => {
  const value = mkdtempSync(path.join(tmpdir(), 'inknote-plugins-'));
  roots.push(value);
  return value;
};
afterEach(() =>
  roots
    .splice(0)
    .forEach((root) => rmSync(root, { recursive: true, force: true })),
);

function plugin(files: Record<string, string>) {
  const folder = temp();
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), text);
  }
  return folder;
}
const manifest = (extra: object = {}) =>
  JSON.stringify({
    name: 'mi-plugin',
    version: '1.2.3',
    main: './lib/index.js',
    description: 'Prueba',
    ...extra,
  });

describe('plugin store', () => {
  it('installs and lists a valid plugin without running it', async () => {
    const store = createPluginStore(temp());
    const source = plugin({
      'package.json': manifest(),
      'lib/index.js': 'throw new Error("no debe ejecutarse")',
    });
    expect(await store.install(source)).toEqual({
      ok: true,
      name: 'mi-plugin',
    });
    expect(store.list()).toEqual([
      { name: 'mi-plugin', version: '1.2.3', description: 'Prueba' },
    ]);
  });

  it('bundles code and converts keymaps', async () => {
    const store = createPluginStore(temp());
    await store.install(
      plugin({
        'package.json': manifest(),
        'lib/index.js': 'module.exports = {}',
        'keymaps/a.json': JSON.stringify({
          body: { 'cmd-shift-y': 'mi-plugin:run', 'nada raro!': 'x' },
        }),
      }),
    );
    expect(store.load('mi-plugin')).toMatchObject({
      name: 'mi-plugin',
      main: 'lib/index.js',
      files: { 'lib/index.js': 'module.exports = {}' },
      keymap: [
        {
          selector: 'body',
          keystroke: 'Mod-Shift-y',
          command: 'mi-plugin:run',
        },
      ],
    });
  });

  it.each([
    ['a bad name', { name: '../fuera' }],
    ['a reserved name', { name: 'init' }],
    ['a main outside the plugin', { main: '../../secreto.js' }],
    ['a missing main', { main: './no-existe.js' }],
  ])('rejects %s', async (_label, extra) => {
    const store = createPluginStore(temp());
    const result = await store.install(
      plugin({ 'package.json': manifest(extra), 'lib/index.js': '' }),
    );
    expect(result).toMatchObject({ ok: false });
    expect(store.list()).toEqual([]);
  });

  it('rejects a folder without a manifest', async () => {
    const store = createPluginStore(temp());
    expect(await store.install(temp())).toMatchObject({ ok: false });
  });

  it('does not follow symbolic links', async () => {
    const secret = plugin({ 'secreto.js': 'clave' });
    const source = plugin({ 'package.json': manifest(), 'lib/index.js': '' });
    symlinkSync(
      path.join(secret, 'secreto.js'),
      path.join(source, 'lib/enlace.js'),
    );
    const store = createPluginStore(temp());
    await store.install(source);
    expect(Object.keys(store.load('mi-plugin')!.files)).toEqual([
      'lib/index.js',
    ]);
  });

  it('rejects an oversized plugin', async () => {
    const store = createPluginStore(temp());
    const result = await store.install(
      plugin({
        'package.json': manifest(),
        'lib/index.js': 'x'.repeat(9 * 1024 * 1024),
      }),
    );
    expect(result).toMatchObject({ ok: false });
  });

  it('replaces a previous version', async () => {
    const store = createPluginStore(temp());
    await store.install(
      plugin({
        'package.json': manifest(),
        'lib/index.js': 'uno',
        'lib/vieja.js': '',
      }),
    );
    await store.install(
      plugin({
        'package.json': manifest({ version: '2.0.0' }),
        'lib/index.js': 'dos',
      }),
    );
    expect(store.list()[0].version).toBe('2.0.0');
    expect(store.load('mi-plugin')!.files).toEqual({ 'lib/index.js': 'dos' });
  });

  it('removes only the named plugin', async () => {
    const root = temp();
    const store = createPluginStore(root);
    await store.install(
      plugin({ 'package.json': manifest(), 'lib/index.js': '' }),
    );
    store.remove('../mi-plugin');
    expect(store.list()).toHaveLength(1);
    store.remove('mi-plugin');
    expect(store.list()).toEqual([]);
  });

  it('creates init.js once and loads it as a bundle', () => {
    const root = temp();
    const store = createPluginStore(root);
    expect(store.loadInit()).toBeNull();
    const file = store.ensureInit();
    expect(existsSync(file)).toBe(true);
    writeFileSync(file, 'inkdrop.notifications.addInfo("hola")');
    store.ensureInit();
    expect(readFileSync(file, 'utf8')).toContain('hola');
    expect(store.loadInit()).toMatchObject({ name: 'init', main: 'init.js' });
  });
});

describe('convertKeystroke', () => {
  it.each([
    ['cmd-k', 'Mod-k'],
    ['ctrl-shift-p', 'Ctrl-Shift-p'],
    ['alt-enter', 'Alt-Enter'],
    ['cmd-k cmd-b', 'Mod-k Mod-b'],
    ['f5', 'F5'],
  ])('%s becomes %s', (input, output) =>
    expect(convertKeystroke(input)).toBe(output),
  );
  it('rejects unknown keys', () =>
    expect(convertKeystroke('cmd-nada raro!')).toBeNull());
});

describe('native plugin loading', () => {
  it('returns the folder, styles and keymaps without reading every file', async () => {
    const data = temp();
    const store = createPluginStore(data);
    await store.install(
      plugin({
        'package.json': manifest({
          main: './lib/index',
          configSchema: { opacity: { type: 'number', default: 85 } },
        }),
        'lib/index.js': 'module.exports = {}',
        'node_modules/dep/index.js': 'module.exports = 1',
        'styles/vim.css': '.cm-vim { color: red; }',
        'styles/old.less': '@x: 1;',
        'keymaps/vim.json': JSON.stringify({
          '.cm-editor': { 'ctrl-enter': 'mi-plugin:run' },
        }),
      }),
    );
    const bundle = store.loadNative('mi-plugin');
    expect(bundle).toEqual({
      name: 'mi-plugin',
      root: path.join(data, 'plugins', 'mi-plugin'),
      main: 'lib/index.js',
      styles: ['.cm-vim { color: red; }'],
      configSchema: { opacity: { type: 'number', default: 85 } },
      keymap: [
        {
          selector: '.cm-editor',
          keystroke: 'Ctrl-Enter',
          command: 'mi-plugin:run',
        },
      ],
    });
    expect(store.loadNative('missing')).toBeNull();
    expect(store.loadNative('../escape')).toBeNull();
  });

  it('loads init.js from the profile folder', () => {
    const data = temp();
    const store = createPluginStore(data);
    store.ensureInit();
    expect(store.loadNativeInit()).toMatchObject({
      name: 'init',
      root: data,
      main: 'init.js',
      styles: [],
      keymap: [],
    });
  });
});

describe('catalog installs', () => {
  it('installs an archive with its dependencies, then replaces the old copy', async () => {
    const { create } = await import('tar');
    const data = temp();
    const store = createPluginStore(data);
    const source = plugin({
      'package.json': manifest({ main: './lib/index' }),
      'lib/index.js': 'module.exports = {}',
    });
    const archive = path.join(temp(), 'p.tgz');
    await create({ cwd: source, file: archive, gzip: true }, [
      'package.json',
      'lib',
    ]);
    const calls: string[] = [];
    const result = await store.installArchive(
      new Uint8Array(readFileSync(archive)),
      'mi-plugin',
      async (folder, dependencies) => {
        calls.push(JSON.stringify(dependencies));
        mkdirSync(path.join(folder, 'node_modules', 'dep'), {
          recursive: true,
        });
        writeFileSync(
          path.join(folder, 'node_modules', 'dep', 'package.json'),
          '{}',
        );
      },
      { katex: '^0.16.0' },
    );
    expect(result).toEqual({ ok: true, name: 'mi-plugin' });
    expect(calls).toEqual(['{"katex":"^0.16.0"}']);
    const root = path.join(data, 'plugins', 'mi-plugin');
    expect(
      existsSync(path.join(root, 'node_modules', 'dep', 'package.json')),
    ).toBe(true);
    expect(store.loadNative('mi-plugin')?.main).toBe('lib/index.js');
  });

  it('keeps the installed copy when the archive is the wrong plugin or deps fail', async () => {
    const { create } = await import('tar');
    const data = temp();
    const store = createPluginStore(data);
    await store.install(
      plugin({
        'package.json': manifest(),
        'lib/index.js': 'module.exports = {}',
      }),
    );
    const source = plugin({
      'package.json': manifest({ name: 'otro' }),
      'lib/index.js': '',
    });
    const archive = path.join(temp(), 'p.tgz');
    await create({ cwd: source, file: archive, gzip: true }, [
      'package.json',
      'lib',
    ]);
    const bytes = new Uint8Array(readFileSync(archive));
    expect(
      await store.installArchive(bytes, 'mi-plugin', async () => {}, {}),
    ).toMatchObject({ ok: false });
    expect(store.loadNative('mi-plugin')).not.toBeNull();
    const own = plugin({ 'package.json': manifest(), 'lib/index.js': '' });
    await create({ cwd: own, file: archive, gzip: true }, [
      'package.json',
      'lib',
    ]);
    expect(
      await store.installArchive(
        new Uint8Array(readFileSync(archive)),
        'mi-plugin',
        async () => {
          throw new Error('Ninguna versión de katex cumple «^9».');
        },
        { katex: '^9' },
      ),
    ).toEqual({ ok: false, message: 'Ninguna versión de katex cumple «^9».' });
    expect(store.loadNative('mi-plugin')).not.toBeNull();
  });

  it('runs a package marked as an ES module, also if it was already installed', () => {
    const data = temp();
    const store = createPluginStore(data);
    const root = path.join(data, 'plugins', 'mi-plugin');
    mkdirSync(path.join(root, 'lib'), { recursive: true });
    writeFileSync(
      path.join(root, 'package.json'),
      manifest({ main: './lib/index.js', type: 'module' }),
    );
    writeFileSync(
      path.join(root, 'lib', 'index.js'),
      // Minified, as mermaid 4.1.0 publishes it.
      'export{n as default}from"./chunk.js";',
    );
    writeFileSync(
      path.join(root, 'lib', 'chunk.js'),
      'const n={};let t=1;export{n};',
    );
    expect(store.loadNative('mi-plugin')?.main).toBe('lib/index.js');
    expect(readFileSync(path.join(root, 'lib', 'chunk.js'), 'utf8')).toContain(
      'exports.n = n',
    );
    const saved = JSON.parse(
      readFileSync(path.join(root, 'package.json'), 'utf8'),
    );
    expect(saved.type).toBeUndefined();
    expect(saved.name).toBe('mi-plugin');
    expect(readFileSync(path.join(root, 'lib', 'index.js'), 'utf8')).toMatch(
      /require\(['"]\.\/chunk\.js['"]\)/,
    );
  });

  it('compiles "use babel" and ES module sources to CommonJS, as Inkdrop does', async () => {
    const { create } = await import('tar');
    const data = temp();
    const store = createPluginStore(data);
    const source = plugin({
      'package.json': manifest({ main: './lib/index' }),
      'lib/index.js':
        '"use babel";\nimport { Editor } from "./editor";\nmodule.exports = { activate() { return new Editor(); } };\n',
      'lib/editor.js': 'export class Editor {}\n',
      'lib/plain.js': 'module.exports = "import x from y";\n',
    });
    const archive = path.join(temp(), 'p.tgz');
    await create({ cwd: source, file: archive, gzip: true }, [
      'package.json',
      'lib',
    ]);
    expect(
      await store.installArchive(
        new Uint8Array(readFileSync(archive)),
        'mi-plugin',
        async () => {},
        {},
      ),
    ).toEqual({ ok: true, name: 'mi-plugin' });
    const lib = path.join(data, 'plugins', 'mi-plugin', 'lib');
    const index = readFileSync(path.join(lib, 'index.js'), 'utf8');
    expect(index).toMatch(/require\(['"]\.\/editor['"]\)/);
    expect(index).not.toMatch(/^import /m);
    expect(readFileSync(path.join(lib, 'editor.js'), 'utf8')).toContain(
      'exports.Editor',
    );
    expect(readFileSync(path.join(lib, 'plain.js'), 'utf8')).toBe(
      'module.exports = "import x from y";\n',
    );
  });

  it('compiles module files with JSX and leaves files it cannot compile, like test files', async () => {
    const { create } = await import('tar');
    const data = temp();
    const store = createPluginStore(data);
    const source = plugin({
      'package.json': manifest({ main: './lib/index' }),
      'lib/index.js': 'module.exports = {};\n',
      'test/view.test.js':
        'import React from "react";\nexport const view = <div />;\n',
      'test/broken.js': 'import { from;\n',
    });
    const archive = path.join(temp(), 'p.tgz');
    await create({ cwd: source, file: archive, gzip: true }, [
      'package.json',
      'lib',
      'test',
    ]);
    expect(
      await store.installArchive(
        new Uint8Array(readFileSync(archive)),
        'mi-plugin',
        async () => {},
        {},
      ),
    ).toEqual({ ok: true, name: 'mi-plugin' });
    const root = path.join(data, 'plugins', 'mi-plugin');
    expect(
      readFileSync(path.join(root, 'test', 'view.test.js'), 'utf8'),
    ).toMatch(/require\(['"]react['"]\)/);
    expect(readFileSync(path.join(root, 'test', 'broken.js'), 'utf8')).toBe(
      'import { from;\n',
    );
  });
});
