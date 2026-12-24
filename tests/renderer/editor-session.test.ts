// @vitest-environment jsdom
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it } from 'vitest';
import {
  connectEditorSession,
  forgetOldEditorSessions,
} from '../../src/renderer/editor/editor-session';

afterEach(() => sessionStorage.clear());

it('keeps each note selection separate and clamps restored cursors after an external edit', () => {
  const preview = document.createElement('aside');
  const create = (body: string) =>
    new EditorView({ state: EditorState.create({ doc: body }) });
  const first = create('a longer document');
  const saved = connectEditorSession(first, preview, 'first', sessionStorage);
  first.dispatch({ selection: { anchor: 8, head: 12 } });
  saved.destroy();
  first.destroy();
  const other = create('other note');
  const otherSession = connectEditorSession(
    other,
    preview,
    'other',
    sessionStorage,
  );
  expect(other.state.selection.main.head).toBe(0);
  otherSession.destroy();
  other.destroy();
  const restored = create('a longer document');
  const restoredSession = connectEditorSession(
    restored,
    preview,
    'first',
    sessionStorage,
  );
  expect(restored.state.selection.main).toMatchObject({ anchor: 8, head: 12 });
  restoredSession.destroy();
  restored.destroy();
  const shortened = create('small');
  const shortSession = connectEditorSession(
    shortened,
    preview,
    'first',
    sessionStorage,
  );
  expect(shortened.state.selection.main.head).toBe(5);
  shortSession.destroy();
  shortened.destroy();
});

it('ignores corrupted coordinates without preventing editing', () => {
  sessionStorage.setItem(
    'inknote.editor-session.test',
    '{"head":-1,"top":"bad"}',
  );
  const view = new EditorView({
    state: EditorState.create({ doc: 'editable' }),
  });
  const session = connectEditorSession(
    view,
    document.createElement('aside'),
    'test',
    sessionStorage,
  );
  view.dispatch({ changes: { from: 0, insert: 'still ' } });
  expect(view.state.doc.toString()).toBe('still editable');
  session.destroy();
  view.destroy();
});

it('waits for a rendered preview before restoring its position', () => {
  const preview = document.createElement('aside');
  const snapshot = {
    anchor: 0,
    head: 0,
    line: 0,
    offset: 0,
    left: 0,
    previewTop: 320,
    savedAt: 1,
  };
  const key = 'inknote.editor-session.read';
  sessionStorage.setItem(key, JSON.stringify(snapshot));
  const view = new EditorView({ state: EditorState.create({ doc: 'text' }) });
  const session = connectEditorSession(view, preview, 'read', sessionStorage);
  window.dispatchEvent(new Event('beforeunload'));
  expect(JSON.parse(sessionStorage.getItem(key)!).previewTop).toBe(320);
  session.previewRendered();
  expect(preview.scrollTop).toBe(320);
  // Later renders belong to the reader's own scrolling.
  preview.scrollTop = 40;
  session.previewRendered();
  expect(preview.scrollTop).toBe(40);
  session.destroy();
  view.destroy();
});

it('remembers only the most recent notes and leaves other data alone', () => {
  sessionStorage.setItem('plugin.data', 'mine');
  for (const [index, id] of ['old', 'recent', 'newest'].entries())
    sessionStorage.setItem(
      `inknote.editor-session.${id}`,
      JSON.stringify({
        anchor: 0,
        head: 0,
        line: 0,
        offset: 0,
        left: 0,
        previewTop: 0,
        savedAt: index + 1,
      }),
    );
  sessionStorage.setItem('inknote.editor-session.broken', '{');
  forgetOldEditorSessions(sessionStorage, 2);
  expect(Object.keys(sessionStorage).sort()).toEqual([
    'inknote.editor-session.newest',
    'inknote.editor-session.recent',
    'plugin.data',
  ]);
});
