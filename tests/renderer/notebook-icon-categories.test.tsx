// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { NotebookIconPicker } from '../../src/renderer/components/notebook-icon';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { emptyLibrary } from '../../src/shared/library';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

it('browses Lucide icons by category, like Inkdrop, besides searching', async () => {
  const { api } = createApi();
  const store = createWorkspaceStore(api);
  store.setState({
    library: {
      ...emptyLibrary,
      notebooks: [
        {
          id: 'b',
          name: 'Código',
          parentId: null,
          icon: 'book',
          count: 0,
          descendantCount: 0,
        },
      ],
    },
  });
  render(
    <WorkspaceProvider store={store}>
      <NotebookIconPicker id="b" onClose={() => {}} />
    </WorkspaceProvider>,
  );
  const tabs = screen.getByRole('tablist', { name: 'Categorías de iconos' });
  expect(
    within(tabs)
      .getByRole('tab', { name: 'Destacados' })
      .getAttribute('aria-selected'),
  ).toBe('true');
  fireEvent.click(await within(tabs).findByRole('tab', { name: 'Desarrollo' }));
  const grid = screen.getByRole('group', { name: 'Iconos de notebook' });
  expect(
    within(grid).getByRole('button', { name: 'Usar icono code-xml' }),
  ).toBeTruthy();
  expect(
    within(grid).queryByRole('button', { name: 'Usar icono dog' }),
  ).toBeNull();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar iconos' }), {
    target: { value: 'dog' },
  });
  expect(
    await within(grid).findByRole('button', { name: 'Usar icono dog' }),
  ).toBeTruthy();
});
