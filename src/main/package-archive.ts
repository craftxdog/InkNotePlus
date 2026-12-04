import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { extract, list } from 'tar';

export interface ArchiveLimits {
  maxEntries: number;
  /** Larger files (README screenshots, say) are skipped, not extracted. */
  maxFileBytes: number;
  maxBytes: number;
}
export const defaultArchiveLimits: ArchiveLimits = {
  maxEntries: 1024,
  maxFileBytes: 5_000_000,
  maxBytes: 30_000_000,
};

/**
 * Extracts a package archive (theme, plugin or npm package) into `folder`.
 * The whole archive is inspected before anything is written: entry count,
 * total size, path traversal, absolute paths, links and devices reject it.
 * npm-style archives wrap their files in one folder (`package/`), which is
 * removed; archives with package.json at the root are kept as they are.
 */
export async function extractPackageArchive(
  bytes: Uint8Array,
  folder: string,
  limits: ArchiveLimits = defaultArchiveLimits,
) {
  await mkdir(folder, { recursive: true });
  const archive = `${folder}.tgz`;
  await writeFile(archive, bytes);
  try {
    let flat = false,
      entries = 0,
      size = 0,
      unsafe = false;
    await list({
      file: archive,
      onReadEntry(entry) {
        const name = entry.path;
        if (name.replace(/^\.\//, '') === 'package.json') flat = true;
        const large = entry.type === 'File' && entry.size > limits.maxFileBytes;
        if (
          ++entries > limits.maxEntries ||
          (!large && (size += entry.size) > limits.maxBytes) ||
          name.split('/').some((part) => part === '..') ||
          name.startsWith('/') ||
          name.includes('\\') ||
          (entry.type !== 'File' && entry.type !== 'Directory')
        )
          unsafe = true;
      },
    });
    if (unsafe) throw new Error('invalid_package');
    await extract({
      file: archive,
      cwd: folder,
      strip: flat ? 0 : 1,
      strict: true,
      preservePaths: false,
      // Second line of defence: only plain files and folders, none large.
      filter: (_name, entry) =>
        'type' in entry &&
        (entry.type === 'Directory' ||
          (entry.type === 'File' && entry.size <= limits.maxFileBytes)),
    });
  } finally {
    await rm(archive, { force: true });
  }
  return path.resolve(folder);
}
