import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { transform } from 'sucrase';
import { keystrokeSchema } from '../../shared/keybindings';
import { extractPackageArchive } from '../package-archive';
import {
  pluginKeymapEntrySchema,
  pluginNameSchema,
  type PluginBundle,
  type PluginNativeBundle,
  type PluginInfo,
  type PluginInstallResponse,
  type PluginKeymapEntry,
} from '../../shared/plugins';

const maxFiles = 400;
const maxBytes = 8 * 1024 * 1024;
// Catalog plugins come as archives that may bundle their own modules.
const pluginArchiveLimits = {
  maxEntries: 4000,
  maxFileBytes: 20_000_000,
  maxBytes: 60_000_000,
};
// Code, data and the styles Inkdrop loads from styles/*.css.
const codeFile = /\.(?:js|cjs|mjs|json|css)$/;
const initFile = 'init.js';
const initTemplate = `// InkNote ejecuta este archivo al iniciar, sin acceso a Node ni a la red.
// inkdrop.commands.add(document.body, {
//   'init:hola': () => inkdrop.notifications.addInfo('Hola'),
// });
`;

const keyNames: Readonly<Record<string, string>> = {
  enter: 'Enter',
  escape: 'Escape',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};
const modifierNames: Readonly<Record<string, string>> = {
  cmd: 'Mod',
  ctrl: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
};

// Inkdrop writes cmd-shift-p, and InkNote stores Mod-Shift-p.
export function convertKeystroke(value: string) {
  const converted = value
    .trim()
    .split(/\s+/)
    .map((stroke) => {
      const parts = stroke.split('-');
      const key = parts.pop() ?? '';
      const name =
        keyNames[key] ?? (/^f\d+$/.test(key) ? key.toUpperCase() : key);
      return [...parts.map((part) => modifierNames[part] ?? '?'), name].join(
        '-',
      );
    })
    .join(' ');
  return !converted.includes('?') &&
    keystrokeSchema.safeParse(converted).success
    ? converted
    : null;
}

function listFiles(root: string) {
  const files: string[] = [];
  const visit = (relative: string) => {
    for (const name of readdirSync(path.join(root, relative))) {
      const child = path.join(relative, name);
      // Symbolic links could expose files from outside the plugin.
      const stat = lstatSync(path.join(root, child));
      if (stat.isDirectory()) {
        if (name !== '.git') visit(child);
      } else if (stat.isFile() && codeFile.test(name))
        files.push(child.split(path.sep).join('/'));
    }
  };
  visit('');
  return files;
}

const readManifest = (root: string) => {
  const parsed = JSON.parse(
    readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as Record<string, unknown>;
  const main = path.posix
    .normalize(String(parsed.main ?? 'index.js'))
    .replace(/^\.\//, '');
  return {
    name: String(parsed.name ?? ''),
    version: String(parsed.version ?? '0.0.0').slice(0, 64),
    description: String(parsed.description ?? '').slice(0, 500),
    main: path.posix.extname(main) ? main : `${main}.js`,
    configSchema:
      parsed.configSchema && typeof parsed.configSchema === 'object'
        ? (parsed.configSchema as Record<string, unknown>)
        : {},
  };
};

// Inkdrop loads a package's styles/*.css (LESS needs a compiler, so it is
// skipped). Large or unreadable sheets are left out.
function readStyles(root: string) {
  const folder = path.join(root, 'styles');
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((file) => file.endsWith('.css'))
    .sort()
    .flatMap((file) => {
      const item = path.join(folder, file);
      const stat = lstatSync(item);
      return stat.isFile() && stat.size <= 1_000_000
        ? [readFileSync(item, 'utf8')]
        : [];
    })
    .slice(0, 16);
}

export function createPluginStore(userData: string) {
  const directory = path.join(userData, 'plugins');
  const init = path.join(userData, initFile);
  const valid = (name: string) =>
    pluginNameSchema.safeParse(name).success && name !== 'init';

  function readKeymap(root: string) {
    const folder = path.join(root, 'keymaps');
    if (!existsSync(folder)) return [];
    const entries: PluginKeymapEntry[] = [];
    for (const file of readdirSync(folder).filter((name) =>
      name.endsWith('.json'),
    )) {
      try {
        const parsed = JSON.parse(
          readFileSync(path.join(folder, file), 'utf8'),
        ) as Record<string, Record<string, unknown>>;
        for (const [selector, bindings] of Object.entries(parsed))
          for (const [keys, command] of Object.entries(bindings)) {
            const keystroke = convertKeystroke(keys);
            const entry = pluginKeymapEntrySchema.safeParse({
              selector,
              keystroke,
              command,
            });
            if (entry.success) entries.push(entry.data);
          }
      } catch {
        // A broken keymap must not stop the plugin from loading.
      }
    }
    return entries.slice(0, 200);
  }

  return {
    list(): PluginInfo[] {
      if (!existsSync(directory)) return [];
      return readdirSync(directory).flatMap((name) => {
        try {
          const manifest = readManifest(path.join(directory, name));
          return manifest.name === name
            ? [
                {
                  name,
                  version: manifest.version,
                  description: manifest.description,
                },
              ]
            : [];
        } catch {
          return [];
        }
      });
    },
    async install(source: string): Promise<PluginInstallResponse> {
      const fail = (message: string) => ({ ok: false as const, message });
      let manifest: ReturnType<typeof readManifest>;
      try {
        manifest = readManifest(source);
      } catch {
        return fail('La carpeta no contiene un package.json válido.');
      }
      if (!valid(manifest.name))
        return fail('El nombre del plugin no es válido.');
      const files = listFiles(source);
      if (manifest.main.startsWith('..') || !files.includes(manifest.main))
        return fail('No se encontró el archivo principal del plugin.');
      const size = files.reduce(
        (total, file) => total + lstatSync(path.join(source, file)).size,
        0,
      );
      if (files.length > maxFiles || size > maxBytes)
        return fail('El plugin supera el tamaño máximo de 8 MB.');
      const target = path.join(directory, manifest.name);
      rmSync(target, { recursive: true, force: true });
      for (const file of files) {
        mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
        cpSync(path.join(source, file), path.join(target, file));
      }
      return { ok: true, name: manifest.name };
    },
    // Installs a catalog archive: extract, check, install npm dependencies,
    // and only then replace the installed copy, so a failure changes nothing.
    async installArchive(
      bytes: Uint8Array,
      expectedName: string,
      installDependencies: (
        folder: string,
        dependencies: Record<string, string>,
      ) => Promise<unknown>,
      dependencies: Record<string, string>,
    ): Promise<PluginInstallResponse> {
      const fail = (message: string) => ({ ok: false as const, message });
      if (!valid(expectedName))
        return fail('El nombre del plugin no es válido.');
      mkdirSync(directory, { recursive: true });
      const temporary = mkdtempSync(path.join(directory, '.install-'));
      try {
        const folder = path.join(temporary, 'package');
        try {
          await extractPackageArchive(bytes, folder, pluginArchiveLimits);
        } catch {
          return fail('El paquete del plugin no es válido.');
        }
        let manifest: ReturnType<typeof readManifest>;
        try {
          manifest = readManifest(folder);
        } catch {
          return fail('El paquete no contiene un package.json válido.');
        }
        if (manifest.name !== expectedName)
          return fail('El paquete descargado no es el plugin pedido.');
        if (
          manifest.main.startsWith('..') ||
          !existsSync(path.join(folder, manifest.main))
        )
          return fail('No se encontró el archivo principal del plugin.');
        compilePackage(folder);
        try {
          await installDependencies(folder, dependencies);
        } catch (error) {
          return fail(
            (error instanceof Error ? error.message : String(error)).slice(
              0,
              300,
            ),
          );
        }
        const target = path.join(directory, manifest.name);
        rmSync(target, { recursive: true, force: true });
        renameSync(folder, target);
        return { ok: true, name: manifest.name };
      } finally {
        rmSync(temporary, { recursive: true, force: true });
      }
    },
    remove(name: string) {
      if (valid(name))
        rmSync(path.join(directory, name), { recursive: true, force: true });
    },
    load(name: string): PluginBundle | null {
      if (!valid(name)) return null;
      const root = path.join(directory, name);
      if (!existsSync(root)) return null;
      const manifest = readManifest(root);
      const files = Object.fromEntries(
        listFiles(root)
          .filter(
            (file) => !file.startsWith('keymaps/') && file !== 'package.json',
          )
          .map((file) => [file, readFileSync(path.join(root, file), 'utf8')]),
      );
      return { name, main: manifest.main, files, keymap: readKeymap(root) };
    },
    // Native plugins run from their folder with Node, so only the folder,
    // styles and keymaps travel to the window; files are never read here.
    loadNative(name: string): PluginNativeBundle | null {
      if (!valid(name)) return null;
      const root = path.join(directory, name);
      if (!existsSync(path.join(root, 'package.json'))) return null;
      // Installed before InkNote handled ES module packages, or from a folder.
      if (isModulePackage(root)) compilePackage(root);
      const manifest = readManifest(root);
      return {
        name,
        root,
        main: manifest.main,
        styles: readStyles(root),
        configSchema: manifest.configSchema,
        keymap: readKeymap(root),
      };
    },
    loadNativeInit(): PluginNativeBundle | null {
      if (!existsSync(init)) return null;
      return {
        name: 'init',
        root: userData,
        main: initFile,
        styles: [],
        keymap: [],
        configSchema: {},
      };
    },
    ensureInit() {
      if (!existsSync(init)) writeFileSync(init, initTemplate, { flag: 'wx' });
      return init;
    },
    loadInit(): PluginBundle | null {
      if (!existsSync(init)) return null;
      return {
        name: 'init',
        main: initFile,
        files: { [initFile]: readFileSync(init, 'utf8') },
        keymap: [],
      };
    },
  };
}

const babelDirective = /^\s*(?:\/\/[^\n]*\n\s*)*['"]use babel['"]/;
const moduleSyntax =
  /^\s*(?:import\s*[\w{*'"]|export\s*[{*]|export\s+(?:default\b|const\b|let\b|var\b|class\b|function\b|async\b))/m;

const readPackage = (root: string) =>
  JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as Record<
    string,
    unknown
  >;
const isModulePackage = (root: string) => readPackage(root).type === 'module';

// The compiled files are CommonJS. Node decides how to read a .js file from
// the package's `type`, so an ES module package must say so too.
function compilePackage(root: string) {
  const { type, ...manifest } = readPackage(root);
  compileModules(root, type === 'module');
  if (type === 'module')
    writeFileSync(
      path.join(root, 'package.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
}

/**
 * Inkdrop compiles a plugin's "use babel" files (ES modules and JSX) when it
 * loads them. InkNote does it once, at install, so the plugin's own .js files
 * (not its dependencies) run as CommonJS in the window.
 */
function compileModules(root: string, everyFile: boolean, relative = '') {
  for (const entry of readdirSync(path.join(root, relative), {
    withFileTypes: true,
  })) {
    const child = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') compileModules(root, everyFile, child);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const file = path.join(root, child);
    const code = readFileSync(file, 'utf8');
    const babel = babelDirective.test(code);
    if (!everyFile && !babel && !moduleSyntax.test(code)) continue;
    // ES modules may use JSX without "use babel"; a file that still does not
    // compile (a test helper, say) stays as it is: it fails only if loaded.
    const attempts: ('imports' | 'jsx')[][] = babel
      ? [['imports', 'jsx']]
      : [['imports'], ['imports', 'jsx']];
    for (const transforms of attempts) {
      try {
        writeFileSync(
          file,
          transform(code, { filePath: file, transforms }).code,
        );
        break;
      } catch {
        // Try the next set of transforms, or leave the file.
      }
    }
  }
}
