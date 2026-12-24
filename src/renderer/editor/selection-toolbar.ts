import { showTooltip, type Tooltip } from '@codemirror/view';
import { imageAtCursor } from './image-dimensions';
import { tableAtCursor, tableEditing } from './table-editor';

type Mount = (element: HTMLElement | null) => void;

// CodeMirror identifies an existing tooltip by its create callback. Keep the
// same host while the selection moves so the toolbar's portal stays mounted.
function floatingHost(className: string, mount: Mount): Tooltip['create'] {
  return (view) => {
    const dom = document.createElement('div');
    dom.className = className;
    dom.hidden = !view.hasFocus;
    mount(dom);
    return {
      dom,
      update(update) {
        if (update.focusChanged) dom.hidden = !update.view.hasFocus;
      },
      destroy() {
        mount(null);
      },
    };
  };
}

export function selectionToolbar(mount: Mount) {
  const create = floatingHost('inknote-floating-format', mount);
  return showTooltip.compute(['selection', 'doc', tableEditing], (state) => {
    const { from, to, empty } = state.selection.main;
    if (
      empty ||
      state.readOnly ||
      state.selection.ranges.length !== 1 ||
      tableAtCursor(state)
    )
      return null;
    return { pos: from, end: to, above: true, create };
  });
}

// Inkdrop floats the table actions above the cursor's row while it is inside
// a table, instead of swapping the editor's top toolbar.
export function tableToolbar(mount: Mount) {
  const create = floatingHost('inknote-floating-table', mount);
  return showTooltip.compute(['selection', 'doc', tableEditing], (state) =>
    state.readOnly || !tableAtCursor(state)
      ? null
      : { pos: state.selection.main.head, above: true, arrow: true, create },
  );
}

// Image sizes float over the image when the editor's bar is hidden.
export function imageToolbar(mount: Mount) {
  const create = floatingHost('inknote-floating-image', mount);
  return showTooltip.compute(['selection', 'doc', tableEditing], (state) =>
    state.readOnly ||
    !state.selection.main.empty ||
    tableAtCursor(state) ||
    !imageAtCursor(state)
      ? null
      : { pos: state.selection.main.head, above: true, arrow: true, create },
  );
}
