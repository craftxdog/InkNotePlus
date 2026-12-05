// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  Button,
  Dialog,
  Modal,
} from '../../src/renderer/plugins/inkdrop-components';

afterEach(cleanup);

it("draws a Dialog with Inkdrop 6's markup", () => {
  const backdrop = vi.fn();
  const escape = vi.fn();
  const { container, rerender } = render(
    <Dialog
      visible
      className="narrow-note-dialog"
      onBackdropClick={backdrop}
      onEscKeyDown={escape}
    >
      <Dialog.Title>Buscar</Dialog.Title>
      <Dialog.Content>
        <input aria-label="consulta" />
      </Dialog.Content>
      <Dialog.Actions>
        <Button primary>Abrir</Button>
      </Dialog.Actions>
    </Dialog>,
  );
  const dialog = screen.getByRole('dialog');
  expect(dialog.className).toMatch(
    /modal-content.*\bdialog\b.*narrow-note-dialog/,
  );
  expect(dialog.parentElement?.className).toMatch(/modal-container/);
  expect(dialog.querySelector('.header')?.textContent).toBe('Buscar');
  expect(dialog.querySelector('.content input')).not.toBeNull();
  expect(screen.getByRole('button', { name: 'Abrir' }).className).toMatch(
    /ui primary button/,
  );
  fireEvent.keyDown(screen.getByLabelText('consulta'), { key: 'Escape' });
  expect(escape).toHaveBeenCalledTimes(1);
  fireEvent.click(dialog);
  expect(backdrop).not.toHaveBeenCalled();
  fireEvent.click(container.querySelector('.modal-container')!);
  expect(backdrop).toHaveBeenCalledTimes(1);
  rerender(<Dialog visible={false}>x</Dialog>);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('focuses a Modal with autofocus and draws icon buttons with a tooltip', () => {
  const close = vi.fn();
  render(
    <Modal visible autofocus className="mermaid-fullscreen">
      <Button
        className="close-button"
        icon="close"
        tooltip="Close"
        onClick={close}
      />
    </Modal>,
  );
  expect(document.activeElement).toBe(screen.getByRole('dialog'));
  // Plugin styles target `.modal-container.<className> .modal-content`.
  expect(
    document.querySelector(
      '.modal-container.mermaid-fullscreen > .modal-content',
    ),
  ).toBe(screen.getByRole('dialog'));
  const button = screen.getByRole('button', { name: 'Close' });
  expect(button.className).toMatch(/ui icon button close-button/);
  expect(button.querySelector('svg')).not.toBeNull();
  fireEvent.click(button);
  expect(close).toHaveBeenCalled();
});

it('closes a Modal with Escape after focus left it, as Inkdrop does', () => {
  const close = vi.fn();
  render(
    <>
      <input aria-label="fuera" />
      <Modal visible onEscKeyDown={close}>
        <p>diagrama</p>
      </Modal>
    </>,
  );
  screen.getByLabelText('fuera').focus();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(close).toHaveBeenCalledTimes(1);
});

it('leaves Escape alone when the Modal is hidden', () => {
  const close = vi.fn();
  render(<Modal visible={false} onEscKeyDown={close} />);
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
});
