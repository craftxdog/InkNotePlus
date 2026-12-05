// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TableToolbar } from '../../src/renderer/components/table-toolbar';

afterEach(cleanup);

it('shows the table actions as icon buttons in groups, like Inkdrop', () => {
  const run = vi.fn();
  render(<TableToolbar run={run} />);
  const toolbar = screen.getByRole('toolbar', { name: 'Tabla' });
  expect(toolbar.querySelector('select')).toBeNull();
  expect(screen.getAllByRole('separator')).toHaveLength(3);
  const labels = screen
    .getAllByRole('button')
    .map((b) => b.getAttribute('aria-label'));
  expect(labels).toEqual([
    'Formatear tabla',
    'Alinear a la izquierda',
    'Centrar columna',
    'Alinear a la derecha',
    'Quitar alineación',
    'Insertar fila arriba',
    'Insertar fila abajo',
    'Insertar columna a la izquierda',
    'Insertar columna a la derecha',
    'Quitar fila',
    'Quitar columna',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Insertar fila arriba' }));
  expect(run).toHaveBeenCalledWith('table-editor:insert-row-above');
});
