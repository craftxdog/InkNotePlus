// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { success } from '../../src/shared/ipc';
import { createApi, firstNote } from '../support/renderer-api';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Reports a fixed window width to every ResizeObserver, as the shell measures it.
function windowWidth(width: number) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        queueMicrotask(() =>
          this.callback(
            [{ target, contentRect: { width } } as ResizeObserverEntry],
            this as unknown as ResizeObserver,
          ),
        );
      }
      unobserve() {}
      disconnect() {}
    },
  );
}

async function openNote() {
  const { api } = createApi({ list: async () => success([firstNote]) });
  render(<App store={createWorkspaceStore(api)} />);
  await screen.findByRole('textbox', { name: 'Contenido Markdown de la nota' });
  await act(async () => {});
}

it('hides the editor bar button that shows the note list when the list is visible', async () => {
  windowWidth(1280);
  await openNote();
  expect(
    screen.queryByRole('button', { name: 'Mostrar lista de notas' }),
  ).toBeNull();
  // The list keeps its own button for the library.
  expect(
    screen.getByRole('button', { name: 'Mostrar u ocultar biblioteca' }),
  ).toBeTruthy();
});

it('keeps it in a narrow window, where it is the way back to the list', async () => {
  windowWidth(600);
  await openNote();
  expect(
    screen.getByRole('button', { name: 'Mostrar lista de notas' }),
  ).toBeTruthy();
});
