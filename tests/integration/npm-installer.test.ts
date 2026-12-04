import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { create } from 'tar';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installDependencies } from '../../src/main/plugins/npm-installer';

let root = '';
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'inknote-npm-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

// Builds an npm-style tarball (files under package/) for a fake registry.
async function tarball(name: string, version: string, extra: object = {}) {
  const work = mkdtempSync(path.join(root, 'pack-'));
  mkdirSync(path.join(work, 'package'));
  writeFileSync(
    path.join(work, 'package', 'package.json'),
    JSON.stringify({ name, version, ...extra }),
  );
  writeFileSync(
    path.join(work, 'package', 'index.js'),
    `module.exports = '${name}@${version}';`,
  );
  const file = path.join(work, 'out.tgz');
  await create({ cwd: work, file, gzip: true }, ['package']);
  return new Uint8Array(readFileSync(file));
}
const integrity = (bytes: Uint8Array) =>
  `sha512-${createHash('sha512').update(bytes).digest('base64')}`;

async function registry(
  packages: Record<
    string,
    {
      version: string;
      dependencies?: Record<string, string>;
      scripts?: object;
    }[]
  >,
  tamper = false,
) {
  const files = new Map<string, Uint8Array>();
  const packuments = new Map<string, unknown>();
  for (const [name, versions] of Object.entries(packages)) {
    const entries: Record<string, unknown> = {};
    for (const item of versions) {
      const bytes = await tarball(name, item.version, item);
      const url = `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${item.version}.tgz`;
      files.set(url, bytes);
      entries[item.version] = {
        version: item.version,
        dependencies: item.dependencies,
        dist: {
          tarball: url,
          integrity: tamper ? integrity(new Uint8Array([1])) : integrity(bytes),
        },
      };
    }
    packuments.set(`https://registry.npmjs.org/${name.replace('/', '%2F')}`, {
      name,
      'dist-tags': { latest: versions.at(-1)!.version },
      versions: entries,
    });
  }
  const requested: string[] = [];
  const fetchResource = async (url: string) => {
    requested.push(url);
    if (packuments.has(url))
      return new TextEncoder().encode(JSON.stringify(packuments.get(url)));
    if (files.has(url)) return files.get(url)!;
    throw new Error(`404 ${url}`);
  };
  return { fetchResource, requested };
}
const read = (...parts: string[]) =>
  readFileSync(path.join(root, 'node_modules', ...parts), 'utf8');

describe('npm dependency installer', () => {
  it('installs the highest matching versions and nested dependencies', async () => {
    const { fetchResource } = await registry({
      katex: [
        { version: '0.15.0' },
        { version: '0.16.9', dependencies: { commander: '^8.0.0' } },
        { version: '1.0.0' },
      ],
      commander: [{ version: '8.3.0' }, { version: '9.0.0' }],
    });
    const result = await installDependencies(
      root,
      { katex: '^0.16.0' },
      { fetchResource },
    );
    expect(read('katex', 'index.js')).toBe("module.exports = 'katex@0.16.9';");
    expect(read('katex', 'node_modules', 'commander', 'index.js')).toBe(
      "module.exports = 'commander@8.3.0';",
    );
    expect(result.installed).toEqual(['katex@0.16.9', 'commander@8.3.0']);
  });

  it('leaves out the modules InkNote provides and never runs install scripts', async () => {
    const { fetchResource, requested } = await registry({
      'date-fns': [
        { version: '3.0.0', scripts: { postinstall: 'touch hacked' } },
      ],
    });
    await installDependencies(
      root,
      { '@codemirror/state': '^6.0.0', react: '^18', 'date-fns': '^3.0.0' },
      { fetchResource },
    );
    expect(requested.some((url) => url.includes('codemirror'))).toBe(false);
    expect(requested.some((url) => url.includes('react'))).toBe(false);
    expect(existsSync(path.join(root, 'node_modules', 'date-fns'))).toBe(true);
    expect(
      existsSync(path.join(root, 'node_modules', 'date-fns', 'hacked')),
    ).toBe(false);
  });

  it('rejects a tarball whose integrity does not match', async () => {
    const { fetchResource } = await registry(
      { dep: [{ version: '1.0.0' }] },
      true,
    );
    await expect(
      installDependencies(root, { dep: '^1.0.0' }, { fetchResource }),
    ).rejects.toThrow('integridad');
    expect(existsSync(path.join(root, 'node_modules', 'dep'))).toBe(false);
  });

  it('explains a version range nothing satisfies and keeps scoped names intact', async () => {
    const { fetchResource } = await registry({
      '@scope/pkg': [{ version: '1.0.0' }],
    });
    await installDependencies(root, { '@scope/pkg': '1.x' }, { fetchResource });
    expect(read('@scope', 'pkg', 'index.js')).toBe(
      "module.exports = '@scope/pkg@1.0.0';",
    );
    // A fresh folder, since the installed copy above would be kept.
    await expect(
      installDependencies(
        path.join(root, 'otra'),
        { '@scope/pkg': '^2.0.0' },
        { fetchResource },
      ),
    ).rejects.toThrow('@scope/pkg');
  });

  it('only downloads from the npm registry', async () => {
    const fetchResource = async () =>
      new TextEncoder().encode(
        JSON.stringify({
          'dist-tags': { latest: '1.0.0' },
          versions: {
            '1.0.0': {
              dist: {
                tarball: 'https://evil.example.com/x.tgz',
                integrity: 'sha512-x',
              },
            },
          },
        }),
      );
    await expect(
      installDependencies(root, { x: '1.0.0' }, { fetchResource }),
    ).rejects.toThrow('registro de npm');
  });
});
