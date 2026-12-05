// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AiSettings } from '../../src/renderer/components/ai-settings';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { failure, success } from '../../src/shared/ipc';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

function mount() {
  const { api } = createApi();
  api.ai.setKey = vi.fn(async () =>
    success({ hasKey: true, persisted: true, fromEnvironment: false }),
  );
  api.ai.status = vi.fn(async (provider: string) =>
    success({
      hasKey: provider === 'anthropic',
      persisted: true,
      fromEnvironment: provider === 'anthropic',
    }),
  );
  // The fake main process keeps its own copy of the preferences.
  void api.preferences.update({ aiEnabled: true });
  const store = createWorkspaceStore(api);
  store.setState({
    preferences: { ...store.getState().preferences, aiEnabled: true },
  });
  render(
    <WorkspaceProvider store={store}>
      <AiSettings />
    </WorkspaceProvider>,
  );
  return { api, store };
}

it('offers Auto, which uses the first configured provider, like Inkdrop', async () => {
  const { store } = mount();
  const provider = screen.getByRole('combobox', { name: 'Proveedor' });
  expect(
    [...provider.querySelectorAll('option')].map((option) => option.value),
  ).toContain('auto');
  fireEvent.change(provider, { target: { value: 'auto' } });
  await waitFor(() =>
    expect(store.getState().preferences.aiProvider).toBe('auto'),
  );
  expect(screen.getByText(/primer proveedor configurado/)).toBeTruthy();
});

it('tells when the Anthropic key comes from ANTHROPIC_API_KEY', async () => {
  mount();
  expect(await screen.findByText(/ANTHROPIC_API_KEY/)).toBeTruthy();
});

it('adds an OpenAI-compatible provider and saves its own key', async () => {
  const { api, store } = mount();
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Añadir proveedor compatible con OpenAI',
    }),
  );
  fireEvent.change(screen.getByLabelText('Nombre'), {
    target: { value: 'Groq' },
  });
  fireEvent.change(screen.getByLabelText('Dirección (base URL)'), {
    target: { value: 'https://api.groq.com/openai/v1' },
  });
  fireEvent.change(screen.getByLabelText('Modelo del proveedor'), {
    target: { value: 'llama-4' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Añadir proveedor' }));
  await waitFor(() =>
    expect(store.getState().preferences).toMatchObject({
      aiProvider: 'compatible:groq',
      aiCompatibleProviders: [
        {
          id: 'groq',
          name: 'Groq',
          baseUrl: 'https://api.groq.com/openai/v1',
          model: 'llama-4',
        },
      ],
    }),
  );
  fireEvent.change(await screen.findByLabelText('Clave de API'), {
    target: { value: 'gsk' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar clave' }));
  await waitFor(() =>
    expect(api.ai.setKey).toHaveBeenCalledWith('compatible:groq', 'gsk'),
  );
});

it('turns the ai.log record on and off', async () => {
  const { store } = mount();
  const logging = screen.getByRole('checkbox', {
    name: /Guardar cada llamada en ai.log/,
  });
  expect((logging as HTMLInputElement).checked).toBe(true);
  fireEvent.click(logging);
  await waitFor(() =>
    expect(store.getState().preferences.aiLogging).toBe(false),
  );
});

it('saves the key with Enter and keeps it, with a message, if saving fails', async () => {
  const { api } = mount();
  fireEvent.change(screen.getByRole('combobox', { name: 'Proveedor' }), {
    target: { value: 'anthropic' },
  });
  const field = screen.getByLabelText('Clave de API');
  fireEvent.change(field, { target: { value: 'sk-ant-1' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  await waitFor(() =>
    expect(api.ai.setKey).toHaveBeenCalledWith('anthropic', 'sk-ant-1'),
  );
  await waitFor(() => expect((field as HTMLInputElement).value).toBe(''));
  api.ai.setKey = vi.fn(async () => failure('unavailable'));
  fireEvent.change(field, { target: { value: 'sk-ant-2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar clave' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(
    /No se pudo guardar la clave/,
  );
  expect((field as HTMLInputElement).value).toBe('sk-ant-2');
});
