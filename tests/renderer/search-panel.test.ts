// @vitest-environment jsdom
import { openSearchPanel } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { searchPanel } from '../../src/renderer/editor/search-panel';

let view: EditorView;
afterEach(() => view.destroy());

function open(doc: string) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, extensions: [searchPanel] }),
  });
  openSearchPanel(view);
  const field = screen.getByRole<HTMLInputElement>('textbox', {
    name: 'Buscar en la nota',
  });
  const type = (value: string) => fireEvent.input(field, { target: { value } });
  const press = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));
  const status = () => screen.getByRole('status').textContent;
  return { field, type, press, status };
}

it('counts matches while typing and moves through them', () => {
  const { field, type, press, status } = open('uno dos Uno tres uno');
  expect(document.activeElement).toBe(field);
  type('uno');
  expect(status()).toBe('1 de 3');
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(status()).toBe('2 de 3');
  fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
  press('Coincidencia anterior');
  expect(status()).toBe('3 de 3');
  press('Distinguir mayúsculas');
  expect(status()).toBe('2 de 2');
  type('nada');
  expect(status()).toBe('Sin resultados');
});

it('reports a broken regular expression without failing', () => {
  const { type, press, status } = open('a1 b2');
  press('Expresión regular');
  type('[');
  expect(status()).toBe('Expresión no válida');
  type('[a-z]\\d');
  expect(status()).toBe('1 de 2');
});

it('replaces one match or all of them', () => {
  const { type, press } = open('gato gato gato');
  type('gato');
  press('Mostrar reemplazar');
  fireEvent.input(screen.getByRole('textbox', { name: 'Reemplazar por' }), {
    target: { value: 'perro' },
  });
  press('Reemplazar');
  expect(view.state.doc.toString()).toBe('perro gato gato');
  press('Reemplazar todas');
  expect(view.state.doc.toString()).toBe('perro perro perro');
});
