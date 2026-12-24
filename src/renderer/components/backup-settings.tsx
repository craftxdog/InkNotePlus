import { useCallback, useEffect, useState } from 'react';
import {
  ArchiveRestore,
  FolderOpen,
  FolderSearch,
  ShieldCheck,
} from 'lucide-react';
import type { Result } from '../../shared/ipc';
import type {
  BackupCopy,
  BackupStatus,
  RestoreSummary,
} from '../../shared/transfer';
import { useWorkspace } from '../state/workspace-context';
import { SettingGroup } from './settings-controls';

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const problems: Record<NonNullable<BackupStatus['problem']>, string> = {
  missing:
    'No se encuentra la carpeta de respaldo. Conecta el disco o elige otra carpeta.',
  permission:
    'InkNote no tiene permiso para escribir en la carpeta de respaldo.',
  space: 'No queda espacio en el disco del respaldo.',
  other: 'El respaldo automático no pudo escribir en la carpeta configurada.',
};

export function BackupSettings() {
  const transfer = useWorkspace((state) => state.transfer);
  const importNotes = useWorkspace((state) => state.importNotes);
  const exportNotes = useWorkspace((state) => state.exportNotes);
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  useEffect(() => {
    let active = true;
    let receivedEvent = false;
    const unsubscribe = transfer.onBackupChanged((status) => {
      receivedEvent = true;
      setStatus(status);
    });
    void transfer.backupStatus().then((result) => {
      if (!active || receivedEvent) return;
      if (result.ok) setStatus(result.data);
      else
        setMessage({
          text: 'No se pudo leer la configuración de respaldo.',
          error: true,
        });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [transfer]);

  const [copies, setCopies] = useState<BackupCopy[]>([]);
  const directory = status?.directory;
  const lastCompletedAt = status?.lastCompletedAt;
  const refreshCopies = useCallback(async () => {
    if (!directory) return setCopies([]);
    const result = await transfer.backupCopies();
    if (result.ok) setCopies(result.data);
  }, [directory, transfer]);
  useEffect(() => {
    void refreshCopies();
  }, [refreshCopies, lastCompletedAt]);
  const restored = (summary: RestoreSummary | null) => {
    if (!summary) return;
    setMessage({
      text: `Restauración completada · ${plural(summary.notes, 'nota', 'notas')} · ${plural(summary.notebooks, 'notebook', 'notebooks')} · ${plural(summary.copies, 'copia recuperada', 'copias recuperadas')}`,
      error: false,
    });
  };

  async function run<T>(
    action: () => Promise<Result<T>>,
    onSuccess: (value: T) => void,
    errorMessage: string,
  ) {
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await action();
      if (result.ok) onSuccess(result.data);
      else
        setMessage({
          text:
            result.error.code === 'conflict'
              ? 'Guarda los cambios pendientes e inténtalo de nuevo.'
              : errorMessage,
          error: true,
        });
    } catch {
      setMessage({ text: errorMessage, error: true });
    } finally {
      setBusy(false);
    }
  }

  const working = busy || status?.state === 'running';
  return (
    <>
      <SettingGroup title="Respaldo automático">
        <label>
          Carpeta de respaldo
          <input
            type="text"
            readOnly
            value={selection ?? status?.directory ?? ''}
            placeholder="Sin configurar"
          />
        </label>
        <p className="settings-description">
          InkNote guarda cada cambio en una subcarpeta InkNote Backup con notas,
          notebooks, papelera e imágenes, y conserva una copia por día durante
          14 días. Elige una ubicación fuera de los datos de la app. Si ya había
          un respaldo tuyo allí, continúa en él.
        </p>
        <div className="transfer-actions">
          <button
            type="button"
            className="button"
            disabled={working}
            onClick={() =>
              void run(
                transfer.chooseBackupDirectory,
                (directory) => {
                  if (directory) setSelection(directory);
                },
                'No se pudo abrir el selector de carpetas.',
              )
            }
          >
            <FolderOpen size={16} />
            Elegir carpeta…
          </button>
          {selection && (
            <button
              type="button"
              className="button button--primary"
              disabled={working}
              onClick={() =>
                void run(
                  transfer.enableBackup,
                  (status) => {
                    setStatus(status);
                    if (status.state !== 'error') setSelection(null);
                  },
                  'No se pudo escribir el respaldo. Comprueba la carpeta y sus permisos.',
                )
              }
            >
              Aplicar
            </button>
          )}
          {status?.directory && (
            <>
              <button
                type="button"
                className="button"
                disabled={working}
                onClick={() =>
                  void run(
                    transfer.runBackup,
                    (status) => {
                      setStatus(status);
                      void refreshCopies();
                    },
                    'No se pudo actualizar el respaldo.',
                  )
                }
              >
                Respaldar ahora
              </button>
              <button
                type="button"
                className="button"
                disabled={working}
                onClick={() =>
                  void run(
                    transfer.verifyBackup,
                    ({ notes, images, copies }) =>
                      setMessage({
                        text: `Respaldo correcto · ${plural(notes, 'nota', 'notas')} · ${plural(images, 'imagen', 'imágenes')} · ${plural(copies, 'copia', 'copias')}`,
                        error: false,
                      }),
                    'El respaldo está incompleto o dañado. Pulsa «Respaldar ahora» para repararlo.',
                  )
                }
              >
                <ShieldCheck size={16} />
                Comprobar
              </button>
              <button
                type="button"
                className="button"
                disabled={working}
                onClick={() =>
                  void run(transfer.revealBackup, () => {}, problems.missing)
                }
              >
                <FolderSearch size={16} />
                Abrir carpeta
              </button>
              <button
                type="button"
                className="button"
                disabled={working}
                onClick={() =>
                  void run(
                    transfer.disableBackup,
                    (status) => {
                      setStatus(status);
                      setSelection(null);
                    },
                    'No se pudo desactivar el respaldo.',
                  )
                }
              >
                Desactivar
              </button>
            </>
          )}
        </div>
        {status?.state === 'error' && (
          <p role="alert">{problems[status.problem ?? 'other']}</p>
        )}
        <p className="settings-description" role="status">
          {status?.state === 'running'
            ? 'Actualizando respaldo…'
            : status?.lastCompletedAt
              ? `Último respaldo · ${new Date(status.lastCompletedAt).toLocaleString()}`
              : status?.directory
                ? 'Esperando el primer respaldo.'
                : 'Respaldo automático desactivado.'}
        </p>
      </SettingGroup>
      <SettingGroup title="Restaurar biblioteca">
        <p className="settings-description">
          Vuelve a un día anterior o selecciona otra carpeta de respaldo. Las
          notas actuales se conservan.
        </p>
        {copies.length > 0 && (
          <ul className="backup-copies" aria-label="Copias por día">
            {copies.map((copy) => {
              const date = new Date(copy.completedAt).toLocaleString(
                undefined,
                { dateStyle: 'medium', timeStyle: 'short' },
              );
              return (
                <li key={copy.id}>
                  <span>{date}</span>
                  <small>{plural(copy.notes, 'nota', 'notas')}</small>
                  <button
                    type="button"
                    className="button"
                    aria-label={`Restaurar la copia del ${date}`}
                    disabled={working}
                    onClick={() =>
                      void run(
                        () => transfer.restoreBackupCopy(copy.id),
                        restored,
                        'No se pudo restaurar esa copia.',
                      )
                    }
                  >
                    Restaurar
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="transfer-actions">
          <button
            type="button"
            className="button"
            disabled={working}
            onClick={() =>
              void run(
                transfer.restoreBackup,
                restored,
                'No se pudo restaurar. Comprueba que la carpeta contiene un respaldo completo de InkNote.',
              )
            }
          >
            <ArchiveRestore size={16} />
            Restaurar desde una carpeta…
          </button>
        </div>
      </SettingGroup>
      <SettingGroup title="Importar notas">
        <p className="settings-description">
          Admite Markdown, HTML, Evernote (.enex) y carpetas de respaldo de
          Inkdrop. Para Notion y Bear, exporta primero a Markdown o TextBundle.
          Las subcarpetas se convierten en notebooks.
        </p>
        <div className="transfer-actions">
          <button
            type="button"
            className="button"
            disabled={working}
            onClick={() => void importNotes('files')}
          >
            Importar archivos…
          </button>
          <button
            type="button"
            className="button"
            disabled={working}
            onClick={() => void importNotes('folder')}
          >
            Importar carpeta…
          </button>
        </div>
      </SettingGroup>
      <SettingGroup title="Exportar biblioteca">
        <p className="settings-description">
          Crea archivos Markdown o HTML con sus adjuntos y la jerarquía de
          notebooks.
        </p>
        <div className="transfer-actions">
          <button
            type="button"
            className="button"
            disabled={working}
            onClick={() =>
              void run(
                transfer.exportLibrary,
                (summary) => {
                  if (!summary) return;
                  const { notes, path, missingAttachments } = summary;
                  const exported =
                    notes === 1
                      ? '1 nota exportada'
                      : `${notes} notas exportadas`;
                  const missing = missingAttachments
                    ? ` · Adjuntos sin recuperar (${missingAttachments})`
                    : '';
                  setMessage({
                    text: `${exported} en ${path}${missing}`,
                    error: false,
                  });
                },
                'No se pudo exportar la biblioteca.',
              )
            }
          >
            Exportar todas las notas…
          </button>
          <button
            type="button"
            className="button"
            disabled={working}
            onClick={() =>
              void exportNotes({ format: 'html', scope: { kind: 'all' } })
            }
          >
            Exportar como HTML…
          </button>
        </div>
      </SettingGroup>
      {busy && (
        <p className="settings-description" role="status">
          Procesando…
        </p>
      )}
      {message && (
        <p
          className="transfer-message"
          role={message.error ? 'alert' : 'status'}
        >
          {message.text}
        </p>
      )}
    </>
  );
}
