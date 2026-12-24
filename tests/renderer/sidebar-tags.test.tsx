// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  SidebarTags,
  shortTagList,
} from '../../src/renderer/components/sidebar-tags';
import { WorkspaceProvider } from '../../src/renderer/state/workspace-context';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { createApi } from '../support/renderer-api';

afterEach(cleanup);

const tags = Array.from({ length: 12 }, (_, index) => ({
  name: `tag-${String(index + 1).padStart(2, '0')}`,
  count: index + 1,
}));

function show(query: string | null = null, count = tags.length) {
  const store = createWorkspaceStore(createApi().api);
  store.setState((state) => ({
    library: { ...state.library, tags: tags.slice(0, count) },
  }));
  const onSelect = vi.fn();
  render(
    <WorkspaceProvider store={store}>
      <SidebarTags query={query} onSelect={onSelect} onMenu={() => {}} />
    </WorkspaceProvider>,
  );
  return onSelect;
}

it('shows the most used tags and keeps the ones in use', () => {
  const names = shortTagList(tags, ['tag-01'], 8).map(({ name }) => name);
  expect(names).toHaveLength(9);
  expect(names[0]).toBe('tag-12');
  expect(names.at(-1)).toBe('tag-01');
  expect(shortTagList(tags, [], 0)).toHaveLength(tags.length);
});

it('opens every tag in a panel with search and order', () => {
  const onSelect = show();
  expect(screen.queryByText('tag-01')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Ver todas/ }));
  const panel = within(screen.getByRole('dialog', { name: 'Etiquetas' }));
  const names = () =>
    panel.getAllByRole('listitem').map((item) => item.textContent);
  expect(names()[0]).toBe('tag-1212');
  fireEvent.change(panel.getByRole('combobox'), { target: { value: 'name' } });
  expect(names()[0]).toBe('tag-011');
  fireEvent.change(panel.getByRole('searchbox'), { target: { value: '03' } });
  expect(names()).toEqual(['tag-033']);
  fireEvent.click(panel.getByRole('button', { name: /tag-03/ }));
  expect(onSelect).toHaveBeenCalledWith('tag-03');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('filters every tag from the section and hides the link when few', () => {
  show('tag-01');
  expect(screen.getByText('tag-01')).toBeTruthy();
  cleanup();
  show(null, 3);
  expect(screen.queryByRole('button', { name: /Ver todas/ })).toBeNull();
});
