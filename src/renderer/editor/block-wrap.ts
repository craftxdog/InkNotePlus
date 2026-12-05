import { isolateHistory } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import type { Command, EditorView } from '@codemirror/view';
import { insertSnippet } from './markdown-completion';

function fenceAt(view: EditorView) {
  const { head } = view.state.selection.main;
  for (
    let node: ReturnType<ReturnType<typeof syntaxTree>['resolve']> | null =
      syntaxTree(view.state).resolve(head, 1);
    node;
    node = node.parent
  )
    if (node.name === 'FencedCode') return node;
  return null;
}

function selectedLines(view: EditorView) {
  const { state } = view;
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from);
  const last = state.doc.lineAt(
    to > from && to === state.doc.lineAt(to).from ? to - 1 : to,
  );
  return { first, last };
}

function apply(
  view: EditorView,
  from: number,
  to: number,
  insert: string,
  cursor: number,
) {
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: cursor },
    scrollIntoView: true,
    annotations: isolateHistory.of('full'),
    userEvent: 'input.format',
  });
  view.focus();
  return true;
}

// Inkdrop's code block button: wraps the selected lines in a fence (cursor
// after the opening ``` to type the language), or removes the fence again.
export const toggleCodeBlock: Command = (view) => {
  const { state } = view;
  if (state.readOnly) return false;
  if (state.selection.main.empty) {
    const fence = fenceAt(view);
    if (!fence) return insertSnippet(view, 'core:insert-code-block');
    const first = state.doc.lineAt(fence.from);
    const last = state.doc.lineAt(fence.to);
    const inner = state.sliceDoc(
      first.to + 1,
      Math.max(first.to + 1, last.from - 1),
    );
    return apply(view, first.from, last.to, inner, first.from);
  }
  const { first, last } = selectedLines(view);
  const before = first.number > 1 ? state.doc.line(first.number - 1) : null;
  const after =
    last.number < state.doc.lines ? state.doc.line(last.number + 1) : null;
  const text = state.sliceDoc(first.from, last.to);
  if (
    first.text.startsWith('```') &&
    /^```\s*$/.test(last.text) &&
    first !== last
  ) {
    const inner = text.split('\n').slice(1, -1).join('\n');
    return apply(view, first.from, last.to, inner, first.from);
  }
  if (
    before &&
    after &&
    before.text.startsWith('```') &&
    /^```\s*$/.test(after.text)
  )
    return apply(view, before.from, after.to, text, before.from);
  return apply(
    view,
    first.from,
    last.to,
    '```\n' + text + '\n```',
    first.from + 3,
  );
};

// Inkdrop's alert button: turns the selected lines into a GitHub alert.
export const toggleAlert: Command = (view) => {
  const { state } = view;
  if (state.readOnly) return false;
  if (state.selection.main.empty)
    return insertSnippet(view, 'core:insert-alert-note');
  const { first, last } = selectedLines(view);
  const lines = state.sliceDoc(first.from, last.to).split('\n');
  const insert = [
    '> [!NOTE]',
    ...lines.map((line) => (line ? `> ${line}` : '>')),
  ].join('\n');
  return apply(view, first.from, last.to, insert, first.from + insert.length);
};
