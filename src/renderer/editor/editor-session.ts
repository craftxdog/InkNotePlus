import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { z } from '../../shared/validation';

const coordinate = z.number().finite().min(0).max(1_000_000_000);
const snapshotSchema = z.object({
  anchor: coordinate.int(),
  head: coordinate.int(),
  // The document position of the first visible line, and how far into it.
  // Heights change with the window, the font and the wrapping; this does not.
  line: coordinate.int(),
  offset: coordinate,
  left: coordinate,
  previewTop: coordinate,
  savedAt: z.number().nonnegative(),
});
const prefix = 'inknote.editor-session.';

/** Keeps the reading position of the notes opened most recently. */
export function forgetOldEditorSessions(storage: Storage, limit = 200) {
  try {
    const sessions: { key: string; savedAt: number }[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const { savedAt } = readSnapshot(storage, key) ?? { savedAt: 0 };
      sessions.push({ key, savedAt });
    }
    sessions.sort((a, b) => b.savedAt - a.savedAt);
    for (const { key } of sessions.slice(limit)) storage.removeItem(key);
  } catch {
    // Positions are a convenience; the notes open without them.
  }
}

function readSnapshot(storage: Storage, key: string) {
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length >= 1024) return;
    return snapshotSchema.safeParse(JSON.parse(raw)).data;
  } catch {
    return;
  }
}

export function connectEditorSession(
  view: EditorView,
  preview: HTMLElement,
  noteId: string,
  storage: Storage,
) {
  const key = `${prefix}${noteId}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A preview shown on its own has no height until its Markdown is rendered.
  let pendingPreviewTop: number | null = null;
  const saved = readSnapshot(storage, key);
  let editorAt = {
    line: saved?.line ?? 0,
    offset: saved?.offset ?? 0,
    left: saved?.left ?? 0,
  };
  let previewTop = saved?.previewTop ?? 0;
  if (saved) {
    const clamp = (position: number) =>
      Math.min(view.state.doc.length, position);
    pendingPreviewTop = saved.previewTop;
    view.dispatch({
      selection: EditorSelection.single(clamp(saved.anchor), clamp(saved.head)),
      effects: EditorView.scrollIntoView(clamp(saved.line), {
        y: 'start',
        yMargin: -saved.offset,
      }),
    });
    view.requestMeasure({
      read: () => saved,
      write(position) {
        view.scrollDOM.scrollLeft = position.left;
        preview.scrollTop = position.previewTop;
      },
    });
  }
  const save = () => {
    clearTimeout(timer);
    const { anchor, head } = view.state.selection.main;
    // A hidden pane reports 0, so it keeps the position it had when visible.
    if (view.scrollDOM.clientHeight) {
      const top = Math.max(
        0,
        view.scrollDOM.scrollTop - view.documentPadding.top,
      );
      const line = view.lineBlockAtHeight(top);
      editorAt = {
        line: line.from,
        offset: Math.max(0, top - line.top),
        left: view.scrollDOM.scrollLeft,
      };
    }
    if (preview.clientHeight && pendingPreviewTop === null)
      previewTop = preview.scrollTop;
    try {
      storage.setItem(
        key,
        JSON.stringify({
          anchor,
          head,
          ...editorAt,
          previewTop,
          savedAt: Date.now(),
        }),
      );
    } catch {
      // SQLite remains the authoritative note store if this storage is full.
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(save, 200);
  };
  view.scrollDOM.addEventListener('scroll', schedule, { passive: true });
  preview.addEventListener('scroll', schedule, { passive: true });
  const window = view.dom.ownerDocument.defaultView;
  window?.addEventListener('beforeunload', save);
  return {
    schedule,
    previewRendered() {
      if (pendingPreviewTop === null) return;
      const top = pendingPreviewTop;
      pendingPreviewTop = null;
      preview.scrollTop = top;
    },
    destroy() {
      save();
      view.scrollDOM.removeEventListener('scroll', schedule);
      preview.removeEventListener('scroll', schedule);
      window?.removeEventListener('beforeunload', save);
    },
  };
}
