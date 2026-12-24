import { useEffect, useState } from 'react';
import type { SyncStatus } from '../../shared/sync';
import { useWorkspace } from '../state/workspace-context';
import { relativeDate } from './relative-date';

export function syncSummary(status: SyncStatus | null) {
  if (!status?.configured)
    return { tone: 'local', text: 'Solo en este equipo' };
  if (status.state === 'syncing')
    return { tone: 'busy', text: 'Sincronizando…' };
  if (status.state === 'error')
    return { tone: 'error', text: 'No se pudo sincronizar' };
  return {
    tone: 'ready',
    text: status.lastSyncAt
      ? `Sincronizado · ${relativeDate(status.lastSyncAt).toLowerCase()}`
      : 'Sincronización activa',
  };
}

/** Where the library lives right now. Opens the synchronization settings. */
export function SyncFooter() {
  const api = useWorkspace((state) => state.syncApi);
  const openSettings = useWorkspace((state) => state.openSettings);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [, setMinute] = useState(0);
  useEffect(() => {
    let active = true;
    void api.status().then((result) => {
      if (active && result.ok) setStatus(result.data);
    });
    const stop = api.onChange(setStatus);
    // Keeps «hace 5 minutos» true while nothing else changes.
    const clock = setInterval(() => setMinute((value) => value + 1), 60_000);
    return () => {
      active = false;
      stop();
      clearInterval(clock);
    };
  }, [api]);
  const { tone, text } = syncSummary(status);
  return (
    <footer className="sidebar-footer">
      <button
        type="button"
        data-tone={tone}
        title="Abrir las preferencias de sincronización"
        onClick={() => openSettings('sync')}
      >
        <span className="local-status-dot" aria-hidden="true" />
        <span className="sync-summary">{text}</span>
      </button>
    </footer>
  );
}
