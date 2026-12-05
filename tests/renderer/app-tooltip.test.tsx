// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TooltipLayer } from '../../src/renderer/components/tooltip-layer';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('replaces the unstable system tooltip with its own, like Inkdrop v6', () => {
  render(
    <>
      <button type="button" title="Nueva nota">
        +
      </button>
      <TooltipLayer />
    </>,
  );
  const button = screen.getByTitle('Nueva nota');
  fireEvent.mouseOver(button);
  expect(button.getAttribute('title')).toBeNull();
  expect(screen.queryByRole('tooltip')).toBeNull();
  act(() => void vi.advanceTimersByTime(600));
  expect(screen.getByRole('tooltip').textContent).toBe('Nueva nota');
  fireEvent.mouseOut(button);
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(button.getAttribute('title')).toBe('Nueva nota');
});

it('keeps the name of an icon-only control while its title is hidden', () => {
  render(
    <>
      <button type="button" title="Cerrar" />
      <TooltipLayer />
    </>,
  );
  fireEvent.mouseOver(screen.getByTitle('Cerrar'));
  expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy();
  fireEvent.mouseOut(screen.getByRole('button', { name: 'Cerrar' }));
  expect(screen.getByRole('button').hasAttribute('aria-label')).toBe(false);
});

it('hides on click and on Escape', () => {
  render(
    <>
      <button type="button" title="Ordenar">
        o
      </button>
      <TooltipLayer />
    </>,
  );
  const button = screen.getByTitle('Ordenar');
  fireEvent.mouseOver(button);
  act(() => void vi.advanceTimersByTime(600));
  fireEvent.mouseDown(button);
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.mouseOut(button);
  fireEvent.mouseOver(button);
  act(() => void vi.advanceTimersByTime(600));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('tooltip')).toBeNull();
});
