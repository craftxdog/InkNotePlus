// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it, vi } from 'vitest';
import { MarkdownEditor } from '../../src/renderer/editor/markdown-editor';
import { defaultPreferences } from '../../src/shared/preferences';

afterEach(cleanup);

const doc = 'Intro\n\n```js\nconst a = 1;\nconst b = 2;\n```\n\nEnd';

function editor() {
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
  view.focus();
  return { container, view };
}

it('shows a copy button when the cursor enters a code block, like Inkdrop', () => {
  const { container, view } = editor();
  expect(
    container.querySelector('button[aria-label="Copiar código"]'),
  ).toBeNull();
  view.dispatch({ selection: { anchor: doc.indexOf('const b') } });
  const button = container.querySelector('button[aria-label="Copiar código"]');
  expect(button).toBeTruthy();
  expect(button?.closest('.cm-line')?.textContent).toContain('```js');
  view.dispatch({ selection: { anchor: doc.length } });
  expect(
    container.querySelector('button[aria-label="Copiar código"]'),
  ).toBeNull();
});

it('copies only the code, without the fences', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  const { container, view } = editor();
  view.dispatch({ selection: { anchor: doc.indexOf('const a') } });
  fireEvent.mouseDown(
    container.querySelector('button[aria-label="Copiar código"]')!,
  );
  fireEvent.click(
    container.querySelector('button[aria-label="Copiar código"]')!,
  );
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith('const a = 1;\nconst b = 2;'),
  );
  await waitFor(() =>
    expect(
      container.querySelector('button[aria-label="Código copiado"]'),
    ).toBeTruthy(),
  );
  expect(view.state.selection.main.head).toBe(doc.indexOf('const a'));
});
