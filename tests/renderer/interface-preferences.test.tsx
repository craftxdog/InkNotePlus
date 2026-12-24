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
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import {
  defaultPreferences,
  preferencesSchema,
} from '../../src/shared/preferences';
import { createApi, firstNote } from '../support/renderer-api';

afterEach(cleanup);

it('applies accent, density and motion to the whole window', async () => {
  const { api } = createApi({ list: async () => success([firstNote]) });
  const store = createWorkspaceStore(api);
  render(<App store={store} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Preferencias' }));
  const { dataset, style } = document.documentElement;
  expect(style.getPropertyValue('--primary-color')).toBe('');
  fireEvent.click(screen.getByRole('radio', { name: 'Violeta' }));
  expect(style.getPropertyValue('--primary-color')).toBe('#8b5cf6');
  fireEvent.click(screen.getByRole('radio', { name: 'Color del tema' }));
  expect(style.getPropertyValue('--primary-color')).toBe('');
  fireEvent.change(
    screen.getByRole('combobox', { name: 'Densidad de la lista de notas' }),
    { target: { value: 'compact' } },
  );
  expect(dataset.density).toBe('compact');
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Reducir animaciones' }),
  );
  expect(dataset.reduceMotion).toBe('true');
  const bar = document.querySelector<HTMLElement>('.editor-statusbar')!;
  expect(bar.textContent).toContain('1 min de lectura');
  await act(() => store.getState().updatePreferences({ showStatusBar: false }));
  expect(bar.hidden).toBe(true);
});

it('adds the new options to existing settings without touching the rest', () => {
  const parsed = preferencesSchema.parse({ lineNumbers: false });
  expect(parsed).toEqual({ ...defaultPreferences, lineNumbers: false });
  expect(parsed.reopenLastNote).toBe(true);
});

it('keeps the settings when a newer version added some it does not know', () => {
  const parsed = preferencesSchema.parse({
    ...defaultPreferences,
    theme: 'catppuccin-mocha',
    futureOption: 1,
  });
  expect(parsed.theme).toBe('catppuccin-mocha');
  expect(parsed).not.toHaveProperty('futureOption');
});

it('moves sharing to the note menu and follows the window preferences', async () => {
  const { api } = createApi({ list: async () => success([firstNote]) });
  const store = createWorkspaceStore(api);
  render(<App store={store} />);
  await screen.findByRole('textbox', { name: 'Contenido Markdown de la nota' });
  const more = document.querySelector('.editor-more')!;
  expect(document.querySelector('.editor-share')).not.toBeNull();
  expect(more.textContent).not.toContain('Copiar con formato');
  await act(() =>
    store.getState().updatePreferences({
      showShareButton: false,
      findBarPlacement: 'fixed',
      blurDialogBackdrop: false,
    }),
  );
  expect(document.querySelector('.editor-share')).toBeNull();
  expect(more.textContent).toContain('Copiar con formato');
  const { dataset } = document.documentElement;
  expect(dataset.findBar).toBe('fixed');
  expect(dataset.dialogBlur).toBe('false');
});
