import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openDatabase } from '../../src/infrastructure/sqlite/database';
import { SqliteLibraryTransfer } from '../../src/infrastructure/sqlite/sqlite-library-transfer';
import { SqliteNoteRepository } from '../../src/infrastructure/sqlite/sqlite-note-repository';
import { SqliteSyncOutbox } from '../../src/infrastructure/sqlite/sqlite-sync-outbox';
import { BackupFiles, maxBackupCopies } from '../../src/main/backup-files';
import { BackupService } from '../../src/main/backup-service';

let temporary: string;
const databases: ReturnType<typeof openDatabase>[] = [];
beforeEach(async () => {
  temporary = await mkdtemp(path.join(tmpdir(), 'inknote-copies-'));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-01T12:00:00.000Z');
});
afterEach(async () => {
  vi.useRealTimers();
  for (const database of databases.splice(0)) database.close();
  await rm(temporary, { recursive: true, force: true });
});

async function profile() {
  const database = openDatabase(':memory:');
  databases.push(database);
  const outbox = new SqliteSyncOutbox(database);
  const notes = new SqliteNoteRepository(database, outbox);
  const userData = await mkdtemp(path.join(temporary, 'profile-'));
  const files = new BackupFiles(
    new SqliteLibraryTransfer(database, notes),
    userData,
    outbox.getDeviceId(),
  );
  const edit = (id: string, body: string) => {
    const { title, revision } = notes.findById(id)!;
    return notes.update({ id, title, body, expectedRevision: revision });
  };
  return { files, notes, edit };
}

const day = (number: number) =>
  vi.setSystemTime(`2026-12-${String(number).padStart(2, '0')}T12:00:00.000Z`);

it('keeps the last state of each day and restores it', async () => {
  const { files, notes, edit } = await profile();
  const target = await profile();
  const note = notes.create({ title: 'Plan', body: 'lunes' });
  const { directory } = await files.create(temporary);
  edit(note.id, 'lunes por la tarde');
  await files.update(directory);
  day(2);
  edit(note.id, 'borrado por error');
  await files.update(directory);
  edit(note.id, 'otra vez');
  await files.update(directory);

  const copies = await files.listCopies(directory);
  expect(copies).toHaveLength(1);
  await target.files.restore(await target.files.read(directory, copies[0].id));
  expect(target.notes.findById(note.id)?.body).toBe('lunes por la tarde');
  expect(await files.check(directory)).toEqual({
    notes: 1,
    images: 0,
    copies: 1,
  });
});

it('drops the oldest days and the files only they used', async () => {
  const { files, notes, edit } = await profile();
  const note = notes.create({ title: 'Diario', body: '0' });
  const { directory } = await files.create(temporary);
  for (let number = 2; number <= maxBackupCopies + 6; number++) {
    day(number);
    edit(note.id, String(number));
    await files.update(directory);
  }
  expect(await files.listCopies(directory)).toHaveLength(maxBackupCopies);
  expect(await readdir(path.join(directory, 'data', 'notes'))).toHaveLength(
    maxBackupCopies + 1,
  );
  await files.check(directory);
});

it('detects damaged files when it checks the backup', async () => {
  const { files, notes } = await profile();
  notes.create({ title: 'Nota', body: 'texto' });
  const { directory } = await files.create(temporary);
  const folder = path.join(directory, 'data', 'notes');
  const file = path.join(folder, (await readdir(folder))[0]);
  await writeFile(
    file,
    (await readFile(file, 'utf8')).replace('texto', 'otro'),
  );
  await expect(files.check(directory)).rejects.toThrow();
  await files.update(directory, true);
  await expect(files.check(directory)).resolves.toMatchObject({ notes: 1 });
});

it('continues its own backup and leaves the backup of another profile alone', async () => {
  const mine = await profile();
  const other = await profile();
  const first = await mine.files.open(temporary);
  expect((await mine.files.open(temporary)).directory).toBe(first.directory);
  expect((await mine.files.open(first.directory)).directory).toBe(
    first.directory,
  );
  const separate = await other.files.open(first.directory);
  expect(separate.directory).not.toBe(first.directory);
  expect(path.dirname(separate.directory)).toBe(path.dirname(first.directory));
});

it('explains why a backup failed and keeps a copy when asked for one', async () => {
  const { files, notes } = await profile();
  notes.create({ title: 'Nota', body: '' });
  const service = new BackupService({
    files,
    directory: null,
    saveDirectory: () => {},
    onStatus: () => {},
  });
  const { directory } = await service.enable(temporary);
  expect((await service.runNow()).state).toBe('idle');
  expect(await service.copies()).toHaveLength(1);
  await rm(directory!, { recursive: true });
  expect(await service.runNow()).toMatchObject({
    state: 'error',
    problem: 'missing',
  });
  service.dispose();
});
