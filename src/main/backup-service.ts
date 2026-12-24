import { realpath } from 'node:fs/promises';
import type {
  BackupCheck,
  BackupCopy,
  BackupStatus,
  RestoreSummary,
} from '../shared/transfer';
import { hasFileError } from './transfer-files';
import type { BackupFiles } from './backup-files';

export class BackupService {
  #status: BackupStatus;
  #queue: Promise<unknown> = Promise.resolve();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #pending = false;
  #operations = 0;

  constructor(
    private readonly options: {
      files: BackupFiles;
      directory: string | null;
      saveDirectory: (directory: string | null) => void;
      onStatus: (status: BackupStatus) => void;
    },
  ) {
    this.#status = {
      directory: options.directory,
      state: 'idle',
      lastCompletedAt: null,
    };
    this.schedule();
  }

  get status(): BackupStatus {
    return this.#status;
  }

  get hasPendingWork(): boolean {
    return this.#pending || this.#operations > 0;
  }

  schedule(): void {
    if (!this.#status.directory) return;
    this.#pending = true;
    this.armTimer(1_000);
  }

  private armTimer(delay: number): void {
    this.#timer ??= setTimeout(() => {
      this.#timer = undefined;
      void this.enqueue(async () => {
        if (this.#pending) await this.write(false);
      });
    }, delay).unref();
  }

  enable(selection: string): Promise<BackupStatus> {
    return this.enqueue(async () => {
      if ((await realpath(selection)) === this.#status.directory)
        return this.write(true);
      const { directory, completedAt } =
        await this.options.files.open(selection);
      this.options.saveDirectory(directory);
      this.publish({ directory, lastCompletedAt: completedAt, state: 'idle' });
      // Include edits committed while the first copy was being written.
      this.schedule();
      return this.#status;
    });
  }

  disable(): Promise<BackupStatus> {
    return this.enqueue(async () => {
      this.options.saveDirectory(null);
      this.clearPending();
      this.publish({ directory: null, lastCompletedAt: null, state: 'idle' });
      return this.#status;
    });
  }

  // Asking for a backup also keeps it as a dated copy.
  runNow(): Promise<BackupStatus> {
    return this.enqueue(async () => {
      const status = await this.write(true);
      if (status.state !== 'error' && status.directory)
        await this.options.files.keepCopy(status.directory);
      return status;
    });
  }

  copies(): Promise<BackupCopy[]> {
    return this.enqueue(async () =>
      this.#status.directory
        ? this.options.files.listCopies(this.#status.directory)
        : [],
    );
  }

  check(): Promise<BackupCheck> {
    return this.enqueue(async () => {
      if (!this.#status.directory) throw new Error('No backup folder.');
      return this.options.files.check(this.#status.directory);
    });
  }

  restore(
    directory: string,
    confirm: (notes: number) => Promise<boolean>,
    copy?: string,
  ): Promise<RestoreSummary | null> {
    return this.enqueue(async () => {
      const backup = await this.options.files.read(directory, copy);
      if (!(await confirm(backup.notes.length))) return null;
      const summary = await this.options.files.restore(backup);
      this.schedule();
      return summary;
    });
  }

  drain(): Promise<void> {
    return this.enqueue(async () => {
      if (this.#pending) await this.write(false);
    });
  }

  dispose(): void {
    this.clearPending();
  }

  private clearPending(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#pending = false;
  }

  private async write(verify: boolean): Promise<BackupStatus> {
    const { directory } = this.#status;
    this.clearPending();
    if (!directory) return this.#status;
    this.publish({ state: 'running' });
    try {
      const lastCompletedAt = await this.options.files.update(
        directory,
        verify,
      );
      this.publish({ state: 'idle', lastCompletedAt });
    } catch (error) {
      this.publish({ state: 'error', problem: backupProblem(error) });
      this.#pending = true;
      this.armTimer(30_000);
    }
    return this.#status;
  }

  private publish(patch: Partial<BackupStatus>): void {
    this.#status = { ...this.#status, problem: undefined, ...patch };
    this.options.onStatus(this.#status);
  }

  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    this.#operations++;
    const next = this.#queue.then(run).finally(() => {
      this.#operations--;
    });
    this.#queue = next.catch(() => {});
    return next;
  }
}

function backupProblem(error: unknown): NonNullable<BackupStatus['problem']> {
  if (hasFileError(error, 'ENOENT')) return 'missing';
  if (hasFileError(error, 'ENOSPC')) return 'space';
  return ['EACCES', 'EPERM', 'EROFS'].some((code) => hasFileError(error, code))
    ? 'permission'
    : 'other';
}
