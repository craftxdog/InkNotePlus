// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PluginContextMenu } from '../../src/renderer/plugins/plugin-host';

afterEach(cleanup);

it('shows plugin menu items on right-click in the editor and runs them', () => {
  const run = vi.fn();
  const host = {
    contextMenuFor: vi.fn((element: Element) =>
      element.closest('.cm-editor')
        ? [{ label: 'Insertar fecha › Hoy', run }]
        : [],
    ),
  };
  render(
    <>
      <div className="cm-editor">
        <p>texto</p>
      </div>
      <p>fuera</p>
      <PluginContextMenu host={host as never} />
    </>,
  );
  fireEvent.contextMenu(screen.getByText('fuera'));
  expect(screen.queryByRole('menu')).toBeNull();
  fireEvent.contextMenu(screen.getByText('texto'));
  fireEvent.click(
    screen.getByRole('menuitem', { name: 'Insertar fecha › Hoy' }),
  );
  expect(run).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('menu')).toBeNull();
});
