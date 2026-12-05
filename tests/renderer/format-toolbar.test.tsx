// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FormatToolbar } from '../../src/renderer/components/format-toolbar';

afterEach(cleanup);

const labels = () =>
  screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));

it('lays out the formatting buttons in the same groups as Inkdrop', () => {
  render(<FormatToolbar run={() => {}} ai />);
  expect(labels()).toEqual([
    'Asistente de IA',
    'Encabezado',
    'Negrita',
    'Cursiva',
    'Tachado',
    'Resaltar',
    'Enlace',
    'Código',
    'Bloque de código',
    'Lista con viñetas',
    'Lista numerada',
    'Lista de tareas',
    'Cita',
    'Alerta',
  ]);
  expect(screen.getAllByRole('separator')).toHaveLength(3);
});

it('hides the AI button while AI is off and runs the highlight command', () => {
  const run = vi.fn();
  render(<FormatToolbar run={run} ai={false} />);
  expect(screen.queryByRole('button', { name: 'Asistente de IA' })).toBeNull();
  expect(screen.getAllByRole('separator')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Resaltar' }));
  expect(run).toHaveBeenCalledWith('core:toggle-inline-mark-tag');
});

it('highlights with Cmd/Ctrl+Shift+H by default', async () => {
  const { shortcutCommands } = await import('../../src/shared/keybindings');
  expect(
    shortcutCommands.find(({ id }) => id === 'core:toggle-inline-mark-tag'),
  ).toMatchObject({ key: 'Mod-Shift-h' });
});
