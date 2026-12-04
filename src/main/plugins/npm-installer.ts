import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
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
 * would for production, without running any install script. Each package
 * gets its own nested node_modules, so every version resolves correctly.
 * Tarballs come only from the npm registry and must match their SHA-512.
 */
export async function installDependencies(
  root: string,
  dependencies: Record<string, string>,
  { fetchResource }: { fetchResource: FetchResource },
) {
  const installed: string[] = [];
  async function install(folder: string, wanted: Record<string, string>) {
    for (const [name, range] of Object.entries(wanted)) {
      if (providedByHost(name)) continue;
      const target = path.join(folder, 'node_modules', ...name.split('/'));
      // A package that ships its dependency keeps it.
      if (existsSync(path.join(target, 'package.json'))) continue;
      if (installed.length >= maxPackages)
        throw new Error('El plugin necesita demasiados paquetes de npm.');
      const packument = JSON.parse(
        new TextDecoder().decode(
          await fetchResource(
            `${registry}${name.replace('/', '%2F')}`,
            50_000_000,
          ),
        ),
      ) as Packument;
      const versions = Object.keys(packument.versions ?? {});
      const version =
        packument['dist-tags']?.[range] ??
        semver.maxSatisfying(versions, range || '*');
      const release = version ? packument.versions?.[version] : undefined;
      if (!version || !release)
        throw new Error(`Ninguna versión de ${name} cumple «${range}».`);
      const tarball = release.dist?.tarball ?? '';
      if (!tarball.startsWith(registry))
        throw new Error(
          `${name} no se descarga del registro de npm; no se instala.`,
        );
      const bytes = await fetchResource(tarball, npmArchiveLimits.maxBytes);
      verifyIntegrity(name, bytes, release.dist?.integrity ?? '');
      await extractPackageArchive(bytes, target, npmArchiveLimits);
      installed.push(`${name}@${version}`);
      await install(target, release.dependencies ?? {});
    }
  }
  await install(root, dependencies);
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
