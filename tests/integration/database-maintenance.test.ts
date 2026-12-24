import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openDatabase } from '../../src/infrastructure/sqlite/database';
import {
  maintainDatabase,
  scheduleMaintenance,
} from '../../src/infrastructure/sqlite/maintenance';
import {
  SqliteNoteRepository,
  noOperationLog,
} from '../../src/infrastructure/sqlite/sqlite-note-repository';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'inknote-maintenance-'));
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(directory, { recursive: true, force: true });
});

const now = new Date('2026-12-22T12:00:00.000Z');

function library(file = ':memory:') {
  const database = openDatabase(file);
  const notes = new SqliteNoteRepository(database, noOperationLog);
  vi.useFakeTimers({ toFake: ['Date'] });
  const write = (times: string[], body = (time: string) => time) => {
    vi.setSystemTime(times[0]);
    let note = notes.create({ title: 'Nota', body: body(times[0]) });
    for (const time of times.slice(1)) {
      vi.setSystemTime(time);
      note = notes.update({
        id: note.id,
        title: note.title,
        body: body(time),
        expectedRevision: note.revision,
      });
    }
    return note;
  };
  const revisions = (id: string) =>
    database
      .prepare(
        'SELECT revision FROM note_revisions WHERE note_id = ? ORDER BY revision',
      )
      .all(id)
      .map((row) => row.revision);
  return { database, notes, write, revisions };
}

it('keeps a day complete, then one revision per hour and one per day', () => {
  const { database, write, revisions } = library();
  const note = write([
    '2026-10-01T08:00:00.000Z', // 1: creation, always kept
    '2026-10-01T09:00:00.000Z',
    '2026-10-01T22:00:00.000Z', // 3: last of that day
    '2026-12-10T10:05:00.000Z',
    '2026-12-10T10:55:00.000Z', // 5: last of that hour
    '2026-12-10T11:01:00.000Z', // 6
    '2026-12-22T11:00:00.000Z', // 7
    '2026-12-22T11:00:01.000Z', // 8
    '2026-12-22T11:00:02.000Z', // 9
  ]);
  expect(maintainDatabase(database, now).revisions).toBe(2);
  expect(revisions(note.id)).toEqual([1, 3, 5, 6, 7, 8, 9]);
  expect(maintainDatabase(database, now).revisions).toBe(0);
  database.close();
});

it.each([
  ['extended', [1, 3, 4, 5]],
  ['all', [1, 2, 3, 4, 5]],
] as const)('respects the %s history the user chose', (history, kept) => {
  const { database, write, revisions } = library();
  const note = write([
    '2026-10-01T08:00:00.000Z',
    '2026-10-01T09:00:00.000Z',
    '2026-10-01T10:00:00.000Z',
    '2026-12-10T10:05:00.000Z',
    '2026-12-10T10:06:00.000Z',
  ]);
  maintainDatabase(database, now, history);
  expect(revisions(note.id)).toEqual(kept);
  database.close();
});

it('never removes the current content of a note', () => {
  const { database, notes, write, revisions } = library();
  const old = write(['2026-01-01T08:00:00.000Z', '2026-01-01T08:00:01.000Z']);
  maintainDatabase(database, now);
  expect(revisions(old.id)).toEqual([1, 2]);
  expect(notes.findById(old.id)?.body).toBe('2026-01-01T08:00:01.000Z');
  database.close();
});

it('empties the unused queue and gives the space back to the disk', async () => {
  const file = path.join(directory, 'library.sqlite');
  const { database, write } = library(file);
  const text = 'x'.repeat(500_000);
  write(
    Array.from(
      { length: 50 },
      (_, index) => `2026-10-01T08:00:${String(index).padStart(2, '0')}.000Z`,
    ),
    () => text,
  );
  database.exec(`
    INSERT INTO sync_outbox VALUES
      ('a', 'note', 'n', 'upsert', '{}', 1, 'device', 0, '2026-10-01', NULL);
  `);
  const before = (await stat(file)).size;
  expect(maintainDatabase(database, now)).toEqual({
    revisions: 48,
    compacted: true,
  });
  expect((await stat(file)).size).toBeLessThan(before / 5);
  expect(
    database.prepare('SELECT count(*) AS count FROM sync_outbox').get(),
  ).toEqual({ count: 0 });
  database.close();
});

it('runs after startup, repeats daily, survives a failure and stops', () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const run = vi.fn(() => {
    throw new Error('busy');
  });
  const stop = scheduleMaintenance(run, { delay: 10, interval: 100 });
  vi.advanceTimersByTime(210);
  expect(run).toHaveBeenCalledTimes(3);
  stop();
  vi.advanceTimersByTime(500);
  expect(run).toHaveBeenCalledTimes(3);
});
