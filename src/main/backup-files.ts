import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { maxBodyLength, maxTitleLength, noteSchema } from '../shared/ipc';
import type { BackupCheck, BackupCopy } from '../shared/transfer';
import { tagRecordSchema, type TagRecord } from '../shared/tags';
import { z } from '../shared/validation';
import {
  notebookRecordSchema,
  noteVersionSchema,
  recoveryRecordSchema,
  orderNotebooks,
  type NoteVersion,
  type SqliteLibraryTransfer,
} from '../infrastructure/sqlite/sqlite-library-transfer';
import {
  digest,
  hasFileError,
  imageFileName,
  makeUniqueDirectory,
  readManagedImage,
  readRegularFile,
  requireDirectory,
  writeAtomic,
} from './transfer-files';

const maxIndexBytes = 128 * 1024 * 1024;
const backupFolder = 'InkNote Backup';
const backedUpNoteSchema = noteSchema.extend({
  title: z.string().max(maxTitleLength),
  body: z.string().max(maxBodyLength),
});
const checkedNoteVersionSchema = noteVersionSchema.extend({
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
type CheckedNoteVersion = z.output<typeof checkedNoteVersionSchema>;
const legacyManifestSchema = z
  .object({
    format: z.literal('inknote-backup'),
    version: z.literal(1),
    owner: z.uuid(),
    completedAt: z.string().datetime(),
    notebooks: z.string().regex(/^[a-f0-9]{64}$/),
    tags: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    notes: z.array(noteVersionSchema),
    images: z.array(z.string().regex(imageFileName)),
  })
  .strict();
const manifestSchema = z.discriminatedUnion('version', [
  legacyManifestSchema,
  legacyManifestSchema.extend({
    version: z.literal(2),
    notes: z.array(checkedNoteVersionSchema),
    recoveries: z.array(recoveryRecordSchema).default([]),
  }),
]);
type Manifest = z.output<typeof manifestSchema>;
type ManifestFile = { manifest: Manifest; json: string };

/** Days of dated copies kept next to the live backup. */
export const maxBackupCopies = 14;
const copyFileName = /^(\d{8}T\d{9}Z)\.json$/;
const copyId = (completedAt: string) =>
  new Date(completedAt).toISOString().replace(/[-:.]/g, '');

export class BackupFiles {
  constructor(
    private readonly library: SqliteLibraryTransfer,
    private readonly userData: string,
    private readonly owner: string,
  ) {}

  async create(
    parent: string,
  ): Promise<{ directory: string; completedAt: string }> {
    const location = await realpath(parent);
    await this.requireOutsideProfile(location);
    const directory = await makeUniqueDirectory(location, backupFolder);
    try {
      const layout = backupLayout(directory);
      await mkdir(path.dirname(layout.manifest), { mode: 0o700 });
      await mkdir(path.dirname(layout.notebooks), { mode: 0o700 });
      await mkdir(path.join(directory, '_deleted'), { mode: 0o700 });
      for (const child of [
        layout.notebooks,
        layout.notes,
        layout.trash,
        layout.images,
      ])
        await mkdir(child, { mode: 0o700 });
      return {
        directory,
        completedAt: await this.write(directory, null, false),
      };
    } catch (error) {
      await rm(directory, { recursive: true, force: true });
      throw error;
    }
  }

  // Choosing the same place again continues its backup instead of leaving a
  // second folder behind. A backup owned by another profile is never touched.
  async open(
    selection: string,
  ): Promise<{ directory: string; completedAt: string }> {
    const location = await realpath(selection);
    let parent = location;
    for (const directory of [location, path.join(location, backupFolder)]) {
      const existing = await readManifest(directory).catch(() => null);
      if (existing?.manifest.owner === this.owner)
        return { directory, completedAt: await this.update(directory, true) };
      // Never nest a new backup inside someone else's.
      if (existing && directory === location) parent = path.dirname(location);
    }
    return this.create(parent);
  }

  async update(directory: string, verify = false): Promise<string> {
    await this.requireOutsideProfile(await realpath(directory));
    const previous = await readManifest(directory);
    if (previous.manifest.owner !== this.owner)
      throw new Error('Backup belongs to another profile.');
    return this.write(directory, previous, verify);
  }

  private async write(
    directory: string,
    index: ManifestFile | null,
    verify: boolean,
  ): Promise<string> {
    const layout = await checkedLayout(directory);
    const previous = index?.manifest;
    const snapshot = this.library.withWriteLock(() => ({
      versions: this.library.listVersions(),
      notebooks: JSON.stringify(this.library.listNotebooks()),
      tags: JSON.stringify(this.library.listTags()),
      recoveries: this.library.listRecoveries(),
    }));
    const notes: CheckedNoteVersion[] = [];
    const previousNotes = new Map(
      previous?.notes.map((note) => [note.id, note]),
    );
    for (const version of snapshot.versions) {
      const cached = previousNotes.get(version.id);
      if (
        !verify &&
        cached &&
        'sha256' in cached &&
        cached.revision === version.revision &&
        cached.trashed === version.trashed
      ) {
        notes.push(cached);
        continue;
      }
      const note = this.library.readNote(version.id);
      if (!note || note.revision !== version.revision)
        throw new Error('Library changed during backup.');
      const json = JSON.stringify(note);
      const checked = { ...version, sha256: digest(json) };
      await writeAtomic(noteFile(layout, checked), json);
      notes.push(checked);
    }

    const notebooks = digest(snapshot.notebooks);
    if (verify || notebooks !== previous?.notebooks)
      await writeAtomic(notebookFile(layout, notebooks), snapshot.notebooks);
    const tags = digest(snapshot.tags);
    if (verify || tags !== previous?.tags)
      await writeAtomic(tagFile(layout, tags), snapshot.tags);

    const imagesDirectory = path.join(this.userData, 'images');
    const images = (
      await readdir(imagesDirectory).catch((error: unknown) => {
        if (hasFileError(error, 'ENOENT')) return [];
        throw error;
      })
    )
      .filter((name) => imageFileName.test(name))
      .sort();
    const previousImages = new Set(previous?.images);
    for (const name of images) {
      if (!verify && previousImages.has(name)) continue;
      const bytes = await readManagedImage(imagesDirectory, name);
      await writeAtomic(path.join(layout.images, name), bytes);
    }
    if (
      !verify &&
      previous &&
      previous.version === 2 &&
      notebooks === previous.notebooks &&
      tags === previous.tags &&
      notes.length === previous.notes.length &&
      notes.every((note) => {
        const prior = previousNotes.get(note.id);
        return prior && noteFileName(note) === noteFileName(prior);
      }) &&
      JSON.stringify(snapshot.recoveries) ===
        JSON.stringify(previous.recoveries) &&
      images.length === previous.images.length &&
      images.every((name) => previousImages.has(name))
    ) {
      return previous.completedAt;
    }
    const completedAt = new Date().toISOString();
    // The first change of a day keeps the previous day's last state, so a
    // mistake can be undone even after the live backup has mirrored it.
    if (index && localDay(index.manifest.completedAt) !== localDay(completedAt))
      await this.saveCopy(layout, index);
    const manifest: Manifest = {
      format: 'inknote-backup',
      version: 2,
      owner: this.owner,
      completedAt,
      notebooks,
      tags,
      notes,
      recoveries: snapshot.recoveries,
      images,
    };
    await this.commitManifest(
      layout.manifest,
      JSON.stringify(manifest),
      index?.json,
    );

    // Each changed document is written before publishing its manifest. Old
    // revisions are disposable only after that commit.
    if (previous) await this.removeUnused(layout, manifest, [previous]);
    return completedAt;
  }

  private async saveCopy(layout: Layout, { manifest, json }: ManifestFile) {
    await mkdir(layout.copies, { recursive: true, mode: 0o700 });
    await requireDirectory(layout.copies);
    await writeAtomic(copyFile(layout, copyId(manifest.completedAt)), json);
  }

  /** Keeps the live backup as today's dated copy. */
  async keepCopy(directory: string): Promise<void> {
    const layout = await checkedLayout(directory);
    await this.saveCopy(layout, await readManifest(directory));
  }

  async listCopies(directory: string): Promise<BackupCopy[]> {
    const layout = await checkedLayout(directory);
    return (await readCopies(layout)).map(({ id, manifest }) => ({
      id,
      completedAt: manifest.completedAt,
      notes: manifest.notes.length,
    }));
  }

  /** Reads every file back and compares it with its checksum. */
  async check(directory: string): Promise<BackupCheck> {
    const { notes, manifest, images } = await this.read(directory);
    const layout = await checkedLayout(directory);
    const copies = await readCopies(layout);
    for (const { id } of copies) await this.read(directory, id);
    const names = new Set([
      ...manifest.images,
      ...copies.flatMap((copy) => copy.manifest.images),
    ]);
    for (const name of names) await readManagedImage(images, name);
    return { notes: notes.length, images: names.size, copies: copies.length };
  }

  // Drops the oldest copies, then the files that no manifest refers to.
  private async removeUnused(
    layout: Layout,
    current: Manifest,
    replaced: Manifest[],
  ) {
    let copies: Awaited<ReturnType<typeof readCopies>>;
    try {
      copies = await readCopies(layout, true);
    } catch {
      // Without knowing what the copies need, keep every file.
      return;
    }
    const days = new Set<string>();
    const kept: Manifest[] = [current];
    const expired: Manifest[] = [...replaced];
    for (const { id, manifest } of copies) {
      const day = localDay(manifest.completedAt);
      if (!days.has(day) && days.size < maxBackupCopies) {
        days.add(day);
        kept.push(manifest);
        continue;
      }
      try {
        await rm(copyFile(layout, id), { force: true });
        expired.push(manifest);
      } catch {
        kept.push(manifest);
      }
    }
    const used = new Set(kept.flatMap((item) => manifestFiles(layout, item)));
    for (const file of new Set(
      expired.flatMap((item) => manifestFiles(layout, item)),
    ))
      if (!used.has(file)) await rm(file, { force: true }).catch(() => {});
  }

  private async commitManifest(
    file: string,
    json: string,
    previous?: string,
  ): Promise<void> {
    if (previous === undefined) return writeAtomic(file, json);
    const staged = path.join(
      path.dirname(file),
      `.manifest-${randomUUID()}.tmp`,
    );
    try {
      await writeAtomic(staged, json);
      // SQLite serializes the short commit across processes using this profile.
      this.library.withWriteLock(() => {
        const current = lstatSync(file);
        if (
          !current.isFile() ||
          current.size !== Buffer.byteLength(previous) ||
          readFileSync(file, 'utf8') !== previous
        )
          throw new Error('Another backup committed first.');
        renameSync(staged, file);
      });
    } finally {
      await rm(staged, { force: true });
    }
  }

  async read(directory: string, copy?: string) {
    const root = await realpath(directory);
    const layout = await checkedLayout(root);
    const source = copy ? copyFile(layout, copy) : layout.manifest;
    const { manifest, json: original } = await readManifest(root, source);
    const books = await readRegularFile(
      notebookFile(layout, manifest.notebooks),
      maxIndexBytes,
    );
    if (digest(books) !== manifest.notebooks)
      throw new Error('Invalid notebook backup.');
    const notebooks = orderNotebooks(
      z.array(notebookRecordSchema).parse(JSON.parse(books.toString())),
    );
    let tags: TagRecord[] = [];
    if (manifest.tags) {
      const tagJson = await readRegularFile(
        tagFile(layout, manifest.tags),
        maxIndexBytes,
      );
      if (digest(tagJson) !== manifest.tags)
        throw new Error('Invalid tag backup.');
      tags = z.array(tagRecordSchema).parse(JSON.parse(tagJson.toString()));
    }
    const ids = new Set<string>();
    const notes = [];
    for (const version of manifest.notes) {
      const json = await readRegularFile(
        noteFile(layout, version),
        7 * 1024 * 1024,
      );
      if ('sha256' in version && digest(json) !== version.sha256)
        throw new Error('Invalid note backup checksum.');
      const note = backedUpNoteSchema.parse(JSON.parse(json.toString()));
      if (
        ids.has(note.id) ||
        note.id !== version.id ||
        note.revision !== version.revision ||
        (note.deletedAt !== null) !== version.trashed
      )
        throw new Error('Invalid note backup.');
      ids.add(note.id);
      notes.push(note);
    }
    if (new Set(manifest.images).size !== manifest.images.length)
      throw new Error('Duplicate attachment.');
    const latest = await readRegularFile(source, maxIndexBytes);
    if (latest.toString() !== original)
      throw new Error('Backup is being updated.');
    return { notebooks, notes, tags, manifest, images: layout.images };
  }

  async restore(backup: Awaited<ReturnType<BackupFiles['read']>>) {
    const staged = await mkdtemp(path.join(this.userData, '.restore-'));
    try {
      for (const name of backup.manifest.images) {
        const bytes = await readManagedImage(backup.images, name);
        await writeAtomic(path.join(staged, name), bytes);
      }
      const images = path.join(this.userData, 'images');
      await mkdir(images, { recursive: true, mode: 0o700 });
      await requireDirectory(images);
      // Content-addressed attachments are safe to reuse even if the SQLite
      // transaction later fails. Commit notes only when every image is present.
      for (const name of backup.manifest.images) {
        const bytes = await readManagedImage(staged, name);
        await writeAtomic(path.join(images, name), bytes);
      }
      return this.library.restore(
        backup.notebooks,
        backup.notes,
        backup.tags,
        backup.manifest.version === 2 ? backup.manifest.recoveries : [],
      );
    } finally {
      await rm(staged, { recursive: true, force: true });
    }
  }

  private async requireOutsideProfile(directory: string): Promise<void> {
    // Resolve both paths through the same API to normalize Windows short names.
    const profile = await realpath(this.userData);
    const relative = path.relative(profile, directory);
    if (
      !relative ||
      (relative !== '..' &&
        !relative.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relative))
    )
      throw new Error('Choose a backup location outside the InkNote profile.');
  }
}

function backupLayout(directory: string) {
  return {
    manifest: path.join(directory, 'state', 'manifest.json'),
    notebooks: path.join(directory, 'data', 'notebooks'),
    notes: path.join(directory, 'data', 'notes'),
    trash: path.join(directory, '_deleted', 'notes'),
    images: path.join(directory, 'data', 'images'),
    copies: path.join(directory, 'state', 'copies'),
  };
}
type Layout = ReturnType<typeof backupLayout>;

async function checkedLayout(directory: string): Promise<Layout> {
  const layout = backupLayout(directory);
  for (const child of [
    directory,
    path.dirname(layout.manifest),
    path.dirname(layout.notes),
    path.dirname(layout.trash),
    layout.notebooks,
    layout.notes,
    layout.trash,
    layout.images,
  ])
    await requireDirectory(child);
  return layout;
}

async function readManifest(
  directory: string,
  manifest = backupLayout(directory).manifest,
): Promise<ManifestFile> {
  await requireDirectory(directory);
  await requireDirectory(path.dirname(manifest));
  const json = (await readRegularFile(manifest, maxIndexBytes)).toString();
  return { manifest: manifestSchema.parse(JSON.parse(json)), json };
}

const copyFile = (layout: Layout, id: string) =>
  path.join(layout.copies, `${id}.json`);

// Newest first. A damaged copy is skipped unless the caller must know them all.
async function readCopies(layout: Layout, strict = false) {
  const names = await readdir(layout.copies).catch((error: unknown) => {
    if (hasFileError(error, 'ENOENT')) return [];
    throw error;
  });
  const copies: { id: string; manifest: Manifest }[] = [];
  for (const name of names.sort().reverse()) {
    const id = copyFileName.exec(name)?.[1];
    if (!id) continue;
    try {
      const json = await readRegularFile(copyFile(layout, id), maxIndexBytes);
      copies.push({
        id,
        manifest: manifestSchema.parse(JSON.parse(json.toString())),
      });
    } catch (error) {
      if (strict) throw error;
    }
  }
  return copies;
}

const localDay = (time: string) => new Date(time).toDateString();

const manifestFiles = (layout: Layout, manifest: Manifest) => [
  ...manifest.notes.map((note) => noteFile(layout, note)),
  notebookFile(layout, manifest.notebooks),
  ...(manifest.tags ? [tagFile(layout, manifest.tags)] : []),
];

function noteFileName(note: NoteVersion & { sha256?: string }): string {
  // Version 2 writes new content before switching the manifest. Never replace
  // bytes still referenced by the last committed snapshot, even on verification.
  return `${note.id}.${note.revision}.${note.trashed ? 'trash.' : ''}${note.sha256 ? `${note.sha256}.` : ''}json`;
}

function noteFile(
  layout: Layout,
  note: NoteVersion & { sha256?: string },
): string {
  return path.join(
    note.trashed ? layout.trash : layout.notes,
    noteFileName(note),
  );
}

function notebookFile(layout: Layout, checksum: string): string {
  return path.join(layout.notebooks, `${checksum}.json`);
}

function tagFile(layout: Layout, checksum: string): string {
  return path.join(path.dirname(layout.notebooks), `tags.${checksum}.json`);
}
