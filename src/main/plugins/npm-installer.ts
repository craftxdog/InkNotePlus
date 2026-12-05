import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import semver from 'semver';
import { extractPackageArchive } from '../package-archive';

const registry = 'https://registry.npmjs.org/';
const npmArchiveLimits = {
  maxEntries: 5000,
  maxFileBytes: 20_000_000,
  maxBytes: 80_000_000,
};
const maxPackages = 300;

// Modules InkNote hands to plugins itself (like Inkdrop). Installing another
// copy would break them: CodeMirror rejects extensions from a second copy.
export function providedByHost(name: string) {
  return (
    name === 'inkdrop' ||
    name === 'event-kit' ||
    name === 'electron' ||
    name === 'react' ||
    name === 'react-dom' ||
    name.startsWith('@codemirror/')
  );
}

interface Packument {
  'dist-tags'?: Record<string, string>;
  versions?: Record<
    string,
    {
      dependencies?: Record<string, string>;
      dist?: { tarball?: string; integrity?: string };
    }
  >;
}

export type FetchResource = (
  url: string,
  maxBytes: number,
) => Promise<Uint8Array>;

/**
 * Installs a plugin's npm dependencies into its node_modules, as `npm install`
 * would for production, without running any install script. Like npm, a
 * package goes to the plugin's node_modules unless a version reachable from
 * the requiring package already satisfies it (which also ends circular
 * dependencies), and nests only when the reachable one conflicts. Tarballs come
 * only from the npm registry and must match their SHA-512.
 */
export async function installDependencies(
  root: string,
  dependencies: Record<string, string>,
  { fetchResource }: { fetchResource: FetchResource },
) {
  const installed: string[] = [];
  const packuments = new Map<string, Promise<Packument>>();
  const packument = (name: string) => {
    let pending = packuments.get(name);
    if (!pending) {
      pending = fetchResource(
        `${registry}${name.replace('/', '%2F')}`,
        50_000_000,
      ).then((bytes) => JSON.parse(new TextDecoder().decode(bytes)));
      packuments.set(name, pending);
    }
    return pending;
  };
  const folderOf = (base: string, name: string) =>
    path.join(base, 'node_modules', ...name.split('/'));
  const versionAt = (folder: string) => {
    try {
      return String(
        JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'))
          .version ?? '',
      );
    } catch {
      return null;
    }
  };

  // `chain` holds the package folders from the plugin root to the requester:
  // the places Node looks in, nearest last.
  async function install(chain: string[], wanted: Record<string, string>) {
    for (const [name, range] of Object.entries(wanted)) {
      if (providedByHost(name)) continue;
      let placement = root;
      let reachable = false;
      for (const base of [...chain].reverse()) {
        const version = versionAt(folderOf(base, name));
        if (version === null) continue;
        // The nearest copy is the one Node loads.
        if (
          version === '' ||
          semver.satisfies(version, range || '*', {
            includePrerelease: true,
          }) ||
          range.includes(':') ||
          range.includes('/')
        )
          reachable = true;
        else placement = chain.at(-1)!;
        break;
      }
      if (reachable) continue;
      if (installed.length >= maxPackages)
        throw new Error('El plugin necesita demasiados paquetes de npm.');
      const info = await packument(name);
      const versions = Object.keys(info.versions ?? {});
      const version =
        info['dist-tags']?.[range] ??
        semver.maxSatisfying(versions, range || '*');
      const release = version ? info.versions?.[version] : undefined;
      if (!version || !release)
        throw new Error(`Ninguna versión de ${name} cumple «${range}».`);
      const tarball = release.dist?.tarball ?? '';
      if (!tarball.startsWith(registry))
        throw new Error(
          `${name} no se descarga del registro de npm; no se instala.`,
        );
      const bytes = await fetchResource(tarball, npmArchiveLimits.maxBytes);
      verifyIntegrity(name, bytes, release.dist?.integrity ?? '');
      const target = folderOf(placement, name);
      await extractPackageArchive(bytes, target, npmArchiveLimits);
      installed.push(`${name}@${version}`);
      await install([...chain, target], release.dependencies ?? {});
    }
  }
  await install([root], dependencies);
  return { installed };
}

function verifyIntegrity(name: string, bytes: Uint8Array, integrity: string) {
  const expected = integrity
    .split(/\s+/)
    .find((entry) => entry.startsWith('sha512-'));
  const actual = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  if (!expected || expected !== actual)
    throw new Error(
      `El paquete ${name} no pasó la comprobación de integridad.`,
    );
}
