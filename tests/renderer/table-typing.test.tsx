// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it } from 'vitest';
import { MarkdownEditor } from '../../src/renderer/editor/markdown-editor';
import { defaultPreferences } from '../../src/shared/preferences';
import { tableCommands } from '../../src/renderer/editor/table-editor';

afterEach(cleanup);

function editor(doc: string, anchor = doc.length) {
  const { container } = render(
    <MarkdownEditor
      value={doc}
      nonce=""
      onView={() => {}}
      onChange={() => {}}
      preferences={defaultPreferences}
    />,
  );
  const view = EditorView.findFromDOM(container.querySelector('.cm-editor')!)!;
  view.dispatch({ selection: { anchor } });
  view.focus();
  return view;
}

const press = (view: EditorView, key: 'Tab' | 'Enter', shiftKey = false) =>
  fireEvent.keyDown(view.contentDOM, {
    key,
    keyCode: key === 'Tab' ? 9 : 13,
    shiftKey,
  });

const type = (view: EditorView, text: string) =>
  view.dispatch(view.state.replaceSelection(text));

const lineOfCursor = (view: EditorView) =>
  view.state.doc.lineAt(view.state.selection.main.head).number;

it('turns a line that starts with a pipe into a table and adds a column with Tab, like Inkdrop', () => {
  const view = editor('| Nombre');
  press(view, 'Tab');
  expect(view.state.doc.toString()).toBe('| Nombre |     |\n| ------ | --- |');
  type(view, 'Edad');
  press(view, 'Tab');
  expect(view.state.doc.toString()).toBe(
    '| Nombre | Edad |     |\n| ------ | ---- | --- |',
  );
  expect(lineOfCursor(view)).toBe(1);
});

it('adds a column with Tab from the last header cell of an existing table', () => {
  const doc = '| a | b |\n|---|---|\n| c | d |';
  const view = editor(doc, doc.indexOf('b') + 1);
  press(view, 'Tab');
  expect(view.state.doc.toString()).toBe(
    '| a   | b   |     |\n| --- | --- | --- |\n| c   | d   |     |',
  );
});

it('jumps to a new row with Enter and keeps every pipe aligned', () => {
  const view = editor('| Nombre | Edad');
  press(view, 'Enter');
  expect(view.state.doc.toString()).toBe(
    '| Nombre | Edad |\n| ------ | ---- |\n|        |      |',
  );
  expect(lineOfCursor(view)).toBe(3);
  type(view, 'Ana');
  press(view, 'Tab');
  type(view, '30');
  press(view, 'Enter');
  expect(view.state.doc.toString()).toBe(
    '| Nombre | Edad |\n| ------ | ---- |\n| Ana    | 30   |\n|        |      |',
  );
  expect(lineOfCursor(view)).toBe(4);
});

it('goes back to the last header cell with Shift+Tab from the first body cell', () => {
  const doc = '| a | b |\n|---|---|\n| c | d |';
  const view = editor(doc, doc.indexOf('c'));
  press(view, 'Tab', true);
  const { from, to } = view.state.selection.main;
  expect(view.state.sliceDoc(from, to)).toBe('b');
  expect(lineOfCursor(view)).toBe(1);
});

it('leaves pipes inside code blocks alone', () => {
  const doc = '```\n| a\n```';
  const view = editor(doc, doc.indexOf('a') + 1);
  press(view, 'Enter');
  expect(view.state.doc.toString()).not.toContain('---');
});

it('inserts a row above and a column to the left from the floating toolbar commands', () => {
  const doc = '| a | b |\n|---|---|\n| c | d |';
  const view = editor(doc, doc.indexOf('d'));
  expect(tableCommands['table-editor:insert-row-above'](view)).toBe(true);
  expect(tableCommands['table-editor:insert-column-left'](view)).toBe(true);
  expect(view.state.doc.toString()).toBe(
    '| a   |     | b   |\n| --- | --- | --- |\n|     |     |     |\n| c   |     | d   |',
  );
  expect(lineOfCursor(view)).toBe(3);
});

it('floats the table toolbar over the table only while the cursor is inside it', () => {
  const hosts: (HTMLElement | null)[] = [];
  const doc = 'Intro\n\n| a | b |\n|---|---|\n| c | d |';
  const { container } = render(
    <MarkdownEditor
      value={doc}
      nonce=""
      onView={() => {}}
      onChange={() => {}}
      onTableToolbar={(host) => hosts.push(host)}
      preferences={defaultPreferences}
    />,
  );
  const view = EditorView.findFromDOM(container.querySelector('.cm-editor')!)!;
  view.focus();
  view.dispatch({ selection: { anchor: doc.indexOf('c') } });
  const host = hosts.at(-1);
  expect(host?.classList.contains('inknote-floating-table')).toBe(true);
  expect(container.contains(host!)).toBe(true);
  view.dispatch({ selection: { anchor: 0 } });
  expect(hosts.at(-1)).toBeNull();
});

it('wraps the selected lines in a code block and in an alert from the toolbar commands', async () => {
  const { editorCommands } =
    await import('../../src/renderer/editor/editor-commands');
  const view = editor('uno\ndos', 0);
  view.dispatch({ selection: { anchor: 0, head: 7 } });
  expect(editorCommands['core:toggle-code-block'](view)).toBe(true);
  expect(view.state.doc.toString()).toBe('```\nuno\ndos\n```');
  expect(view.state.selection.main.head).toBe(3);
  expect(editorCommands['core:toggle-code-block'](view)).toBe(true);
  expect(view.state.doc.toString()).toBe('uno\ndos');
  view.dispatch({ selection: { anchor: 0, head: 7 } });
  expect(editorCommands['core:toggle-alert'](view)).toBe(true);
  expect(view.state.doc.toString()).toBe('> [!NOTE]\n> uno\n> dos');
});
