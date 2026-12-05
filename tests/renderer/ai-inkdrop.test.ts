// @vitest-environment jsdom
import { EditorView } from '@codemirror/view';
import { expect, it } from 'vitest';
import { shortcutCommands } from '../../src/shared/keybindings';
import { preferencesSchema } from '../../src/shared/preferences';
import { executeShortcut } from '../../src/renderer/shortcuts';
import { createWorkspaceStore } from '../../src/renderer/state/workspace-store';
import { createApi } from '../support/renderer-api';

it('offers the three Inkdrop suggestion modes, with Alt+\\ to ask', () => {
  for (const mode of ['auto', 'manual', 'disabled'])
    expect(preferencesSchema.parse({ aiSuggestMode: mode }).aiSuggestMode).toBe(
      mode,
    );
  expect(shortcutCommands.find(({ id }) => id === 'ai:suggest')).toMatchObject({
    key: 'Alt-\\',
  });
});

it('does not ask for a suggestion while suggestions are disabled', () => {
  const store = createWorkspaceStore(createApi().api);
  store.setState({
    preferences: {
      ...store.getState().preferences,
      aiEnabled: true,
      aiSuggestMode: 'disabled',
    },
  });
  const view = new EditorView({ parent: document.body, doc: 'Hola' });
  expect(executeShortcut(store, 'ai:suggest', view.contentDOM)).toBe(false);
  view.destroy();
});
