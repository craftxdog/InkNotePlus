import { Compartment, type Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

type Listener = (view: EditorView) => void;

// Inkdrop plugins reach the note editor through getActiveEditor() and
// onEditorLoad(), and add CodeMirror extensions with the
// `editor:add-extension` command. Every editor reserves a compartment for them.
export function createEditorRegistry() {
  const compartment = new Compartment();
  const extensions: Extension[] = [];
  const loads = new Set<Listener>();
  const unloads = new Set<Listener>();
  let current: EditorView | null = null;
  const reconfigure = () =>
    current?.dispatch({ effects: compartment.reconfigure([...extensions]) });
  const subscribe = (set: Set<Listener>, listener: Listener) => {
    set.add(listener);
    return () => void set.delete(listener);
  };
  return {
    /** The extension slot each editor includes when it is created. */
    extension: () => compartment.of([...extensions]),
    loaded(view: EditorView) {
      current = view;
      for (const listener of Array.from(loads)) listener(view);
    },
    unloaded(view: EditorView) {
      if (current === view) current = null;
      for (const listener of Array.from(unloads)) listener(view);
    },
    active: () => current,
    onLoad: (listener: Listener) => subscribe(loads, listener),
    onUnload: (listener: Listener) => subscribe(unloads, listener),
    addExtension(extension: Extension) {
      extensions.push(extension);
      reconfigure();
    },
    removeExtension(extension: Extension) {
      const index = extensions.indexOf(extension);
      if (index < 0) return;
      extensions.splice(index, 1);
      reconfigure();
    },
  };
}
export type EditorRegistry = ReturnType<typeof createEditorRegistry>;

export const editorRegistry = createEditorRegistry();
