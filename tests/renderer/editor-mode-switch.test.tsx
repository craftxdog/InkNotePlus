// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../src/renderer/app';
import { SettingsDialog } from '../../src/renderer/components/settings-dialog';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import { createApi, firstNote } from '../support/renderer-api';

afterEach(cleanup);

async function openNote(placement: 'top' | 'side') {
  const { api } = createApi({ list: async () => success([firstNote]) });
  const store = createWorkspaceStore(api);
  await store.getState().updatePreferences({
    editorModeSwitchPlacement: placement,
  });
  render(<App store={store} />);
  const group = await screen.findByRole('toolbar', { name: 'Modo del editor' });
  return { store, group };
}

it('shows the mode selector in the top bar by default', async () => {
  const { group } = await openNote('top');
  expect(group.closest('.editor-topbar')).not.toBeNull();
  expect(group.classList.contains('editor-mode-switch--side')).toBe(false);
});

it('reports saving only in the status bar, away from the mode selector', async () => {
  const { store, group } = await openNote('top');
  const topbar = group.closest('.editor-topbar');
  const before = topbar?.textContent;
  const state = document.querySelector('.editor-statusbar [role="status"]');
  expect(state?.textContent).toBe('Guardado localmente');
  act(() => store.getState().updateDraft({ body: 'Texto nuevo' }));
  expect(state?.textContent).toBe('Autoguardado pendiente');
  expect(topbar?.textContent).toBe(before);
});

it('can show it as a vertical bar on the right edge of the visible panes', async () => {
  const { store, group } = await openNote('side');
  expect(group.closest('.editor-topbar')).toBeNull();
  expect(group.closest('.editor-body')).not.toBeNull();
  expect(group.classList.contains('editor-mode-switch--side')).toBe(true);
  expect(group.getAttribute('aria-orientation')).toBe('vertical');
  fireEvent.click(screen.getByRole('button', { name: 'Sólo vista previa' }));
  expect(store.getState().preferences.editorMode).toBe('preview');
});

it('lets the user choose the position in Preferences › Edición', async () => {
  const { api } = createApi();
  const store = createWorkspaceStore(api);
  store.getState().setSettingsOpen(true);
  render(
    <WorkspaceProvider store={store}>
      <SettingsDialog />
    </WorkspaceProvider>,
  );
  fireEvent.click(screen.getByRole('tab', { name: 'Edición' }));
  fireEvent.change(
    screen.getByRole('combobox', { name: 'Posición del selector de modo' }),
    { target: { value: 'side' } },
  );
  expect(store.getState().preferences.editorModeSwitchPlacement).toBe('side');
});
