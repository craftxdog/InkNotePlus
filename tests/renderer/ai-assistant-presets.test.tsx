// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AiAssistantDialog from '../../src/renderer/components/ai-assistant-dialog';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

function mount() {
  const { api } = createApi();
  api.ai.run = vi.fn(async () =>
    success({ status: 'ok' as const, text: 'ok' }),
  );
  const store = createWorkspaceStore(api);
  store.setState({
    aiAssistant: { from: 0, to: 4, text: 'Hola' },
    preferences: { ...store.getState().preferences, aiEnabled: true },
  });
  render(
    <WorkspaceProvider store={store}>
      <AiAssistantDialog />
    </WorkspaceProvider>,
  );
  return { api, store };
}

it('offers the Inkdrop presets, Mermaid diagram and Markdown table included', () => {
  mount();
  for (const name of [
    'Corregir',
    'Resumir',
    'Crear diagrama Mermaid',
    'Convertir a tabla Markdown',
  ])
    expect(screen.getByRole('button', { name })).toBeTruthy();
});

it('saves a custom instruction as a reusable action and removes it', async () => {
  const { api, store } = mount();
  fireEvent.change(screen.getByLabelText('Instrucción para la IA'), {
    target: { value: 'Pásalo a viñetas' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar como acción' }));
  await waitFor(() =>
    expect(store.getState().preferences.aiCustomPrompts).toEqual([
      { label: 'Pásalo a viñetas', instruction: 'Pásalo a viñetas' },
    ]),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Pásalo a viñetas' }));
  await waitFor(() =>
    expect(api.ai.run).toHaveBeenCalledWith(
      expect.objectContaining({ instruction: 'Pásalo a viñetas' }),
    ),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Quitar la acción Pásalo a viñetas' }),
  );
  await waitFor(() =>
    expect(store.getState().preferences.aiCustomPrompts).toEqual([]),
  );
});
