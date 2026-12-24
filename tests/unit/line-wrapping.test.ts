import { expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import {
  defaultPreferences,
  preferencesSchema,
} from '../../src/shared/preferences';
import { unwrappedBlocks } from '../../src/renderer/editor/line-wrapping';

const source =
  'Prose before.\n\n```js\nconst long = "value";\n```\n\n| One | Two |\n| --- | --- |\n| A | B |\n\nProse after.';
function stateAt(position: number) {
  const state = EditorState.create({
    doc: source,
    selection: { anchor: position },
    extensions: [markdown({ base: markdownLanguage })],
  });
  // This fixed fixture must parse completely, even when CI is CPU constrained.
  ensureSyntaxTree(state, source.length, Number.POSITIVE_INFINITY);
  // Publish the completed parser context into the immutable state snapshot.
  // https://github.com/codemirror/language/blob/main/src/language.ts
  return state.update({}).state;
}
it('preserves legacy wrap preferences and defaults new profiles to Inkdrop cursor wrapping', () => {
  expect(defaultPreferences.lineWrapping).toBe('cursor');
  expect(preferencesSchema.parse({ lineWrapping: true }).lineWrapping).toBe(
    'all',
  );
  expect(preferencesSchema.parse({ lineWrapping: false }).lineWrapping).toBe(
    'off',
  );
  for (const mode of ['off', 'all', 'prose', 'cursor'])
    expect(preferencesSchema.parse({ lineWrapping: mode }).lineWrapping).toBe(
      mode,
    );
  expect(
    preferencesSchema.safeParse({ lineWrapping: 'invented' }).success,
  ).toBe(false);
});
const table = '| One | Two |\n| --- | --- |\n| A | B |';
const text = ({ from, to }: { from: number; to: number }) =>
  source.slice(from, to);

it('keeps table rows whole while editing them and wraps them elsewhere', () => {
  const inTable = stateAt(source.indexOf('One'));
  expect(unwrappedBlocks(inTable, 'cursor').map(text)).toEqual([table]);
  expect(unwrappedBlocks(stateAt(0), 'cursor')).toEqual([]);
  expect(unwrappedBlocks(inTable, 'all')).toEqual([]);
});
it('unwraps code only in prose mode, never ordinary paragraphs', () => {
  const state = stateAt(0);
  expect(unwrappedBlocks(state, 'all')).toEqual([]);
  expect(unwrappedBlocks(state, 'off')).toEqual([]);
  expect(
    unwrappedBlocks(state, 'prose').map(({ from, to }) =>
      source.slice(from, to),
    ),
  ).toEqual([
    '```js\nconst long = "value";\n```',
    '| One | Two |\n| --- | --- |\n| A | B |',
  ]);
});
it('publishes the completed tree when the initial parse yields under CPU pressure', () => {
  let now = 0;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => (now += 100));
  try {
    const blocks = unwrappedBlocks(stateAt(0), 'prose');
    expect(blocks.map(({ from, to }) => source.slice(from, to))).toEqual([
      '```js\nconst long = "value";\n```',
      '| One | Two |\n| --- | --- |\n| A | B |',
    ]);
  } finally {
    clock.mockRestore();
  }
});
it('unwraps code only at the cursor, including a fenced block with a code language', () => {
  const code = unwrappedBlocks(stateAt(source.indexOf('const')), 'cursor');
  expect(code.map(text)).toEqual(['```js\nconst long = "value";\n```']);
});

it('keeps every table whole when the user turns table wrapping off', () => {
  const blocks = unwrappedBlocks(stateAt(0), 'all', 0, source.length, false);
  expect(blocks.map(text)).toEqual([table]);
});
