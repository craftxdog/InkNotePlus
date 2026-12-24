import type { DatabaseSync } from 'node:sqlite';
import type { RevisionHistory } from '../../shared/preferences';
import { withSqliteWrite } from './database';

const day = 86_400_000;
// Compact only when it is worth a full rewrite of the file.
const minReclaimedBytes = 16 * 1024 * 1024;

export interface MaintenanceSummary {
  revisions: number;
  compacted: boolean;
}

// Every autosave stores a full copy of the note. Keep them all for a day, then
// one per hour for 30 days and one per day after that. The extended history keeps
// 30 complete days instead of one. The first revision marks
// when the note was created and the newest one is its current content, so both
// always stay.
export function thinRevisions(
  database: DatabaseSync,
  now: Date,
  history: RevisionHistory = 'balanced',
): number {
  if (history === 'all') return 0;
  const complete = history === 'extended' ? 30 : 1;
  const recent = new Date(now.getTime() - complete * day).toISOString();
  const month = new Date(now.getTime() - 30 * day).toISOString();
  return Number(
    database
      .prepare(`
        DELETE FROM note_revisions WHERE rowid IN (
          SELECT id FROM (
            SELECT rowid AS id, revision, created_at,
              ROW_NUMBER() OVER (
                PARTITION BY note_id, substr(
                  created_at, 1, CASE WHEN created_at >= ? THEN 13 ELSE 10 END
                )
                ORDER BY revision DESC
              ) AS position,
              MAX(revision) OVER (PARTITION BY note_id) AS latest
            FROM note_revisions
          )
          WHERE position > 1 AND created_at < ?
            AND revision > 1 AND revision < latest
        )
      `)
      .run(month, recent).changes,
  );
}

export function maintainDatabase(
  database: DatabaseSync,
  now = new Date(),
  history: RevisionHistory = 'balanced',
): MaintenanceSummary {
  const revisions = withSqliteWrite(database, () => {
    // Synchronization compares documents (sync_documents). Nothing reads this
    // queue any more, and older versions left a full note in it on every save.
    database.exec('DELETE FROM sync_outbox');
    return thinRevisions(database, now, history);
  });
  const free =
    readPragma(database, 'freelist_count') * readPragma(database, 'page_size');
  const compacted = free >= minReclaimedBytes;
  if (compacted) database.exec('VACUUM');
  return { revisions, compacted };
}

function readPragma(
  database: DatabaseSync,
  name: 'freelist_count' | 'page_size',
): number {
  return Number(database.prepare(`PRAGMA ${name}`).get()?.[name] ?? 0);
}

// Waits until the window is up, then repeats once a day while the app is open.
export function scheduleMaintenance(
  run: () => void,
  { delay = 20_000, interval = day } = {},
) {
  const safely = () => {
    try {
      run();
    } catch {
      // The library keeps working at its current size; the next run retries.
      console.warn('InkNote could not compact its database.');
    }
  };
  const start = setTimeout(safely, delay);
  const repeat = setInterval(safely, interval);
  return () => {
    clearTimeout(start);
    clearInterval(repeat);
  };
}
