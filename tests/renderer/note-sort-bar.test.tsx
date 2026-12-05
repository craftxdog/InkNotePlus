// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../src/renderer/app';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

it('shows the current note order as text below the search bar, like Inkdrop', async () => {
  const { api } = createApi();
  const store = createWorkspaceStore(api);
  const { container } = render(<App store={store} />);
  const summary = container.querySelector<HTMLElement>(
    '.note-list-sortbar summary',
  );
  expect(summary).toBeTruthy();
  expect(container.querySelector('.note-list-search .sort-menu')).toBeNull();
  expect(summary!.textContent).toContain('Última modificación');
  expect(summary!.getAttribute('aria-label')).toBe(
    'Ordenar notas: Última modificación, descendente',
  );
  fireEvent.click(summary!);
  fireEvent.click(screen.getByRole('button', { name: 'Título' }));
  await waitFor(() => expect(summary!.textContent).toContain('Título'));
  expect(summary!.getAttribute('aria-label')).toBe(
    'Ordenar notas: Título, ascendente',
  );
});
