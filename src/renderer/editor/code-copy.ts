import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  WidgetType,
  type DecorationSet,
} from '@codemirror/view';
import { copyText } from './clipboard';

// Lucide "clipboard-list" and "check", drawn by hand because widgets live
// outside React. Same 24px grid and stroke as the rest of the app's icons.
const icons = {
  copy: [
    ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1', ry: '1' }],
    [
      'path',
      {
        d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2',
      },
    ],
    ['path', { d: 'M12 11h4' }],
    ['path', { d: 'M12 16h4' }],
    ['path', { d: 'M8 11h.01' }],
    ['path', { d: 'M8 16h.01' }],
  ],
  done: [['path', { d: 'M20 6 9 17l-5-5' }]],
} as const;

function icon(name: keyof typeof icons) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({
    width: '16',
    height: '16',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(key, value);
  for (const [tag, attributes] of icons[name]) {
    const child = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes))
      child.setAttribute(key, value);
    svg.append(child);
  }
  return svg;
}

class CopyCodeWidget extends WidgetType {
  constructor(readonly code: string) {
    super();
  }
  eq(other: CopyCodeWidget) {
    return other.code === this.code;
  }
  toDOM() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cm-code-copy';
    const show = (copied: boolean) => {
      const label = copied ? 'Código copiado' : 'Copiar código';
      button.setAttribute('aria-label', label);
      button.title = label;
      button.replaceChildren(icon(copied ? 'done' : 'copy'));
    };
    show(false);
    // Keep the cursor where it is: the button must not move the selection.
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => {
      void copyText(this.code).then((copied) => {
        if (!copied) return;
        show(true);
        setTimeout(() => show(false), 1500);
      });
    });
    return button;
  }
  ignoreEvent() {
    return true;
  }
}

function fenceAtCursor(state: EditorState) {
  const { head } = state.selection.main;
  for (
    let node: ReturnType<ReturnType<typeof syntaxTree>['resolve']> | null =
      syntaxTree(state).resolve(head, -1);
    node;
    node = node.parent
  )
    if (node.name === 'FencedCode') return node;
  return null;
}

function decorate(state: EditorState): DecorationSet {
  if (state.selection.ranges.length !== 1) return Decoration.none;
  const fence = fenceAtCursor(state);
  const body = fence?.getChild('CodeText');
  if (!fence || !body) return Decoration.none;
  const opening = state.doc.lineAt(fence.from);
  // Inside a quote every code line carries the quote marks; copy without them.
  const quote = /^\s*(?:>\s?)+/.exec(opening.text)?.[0];
  let code = state.sliceDoc(body.from, body.to);
  if (quote)
    code = code
      .split('\n')
      .map((line) => line.replace(/^\s*(?:>\s?)+/, ''))
      .join('\n');
  return Decoration.set(
    Decoration.widget({ widget: new CopyCodeWidget(code), side: 1 }).range(
      opening.to,
    ),
  );
}

// Inkdrop v6: "The button appears when your cursor enters a code block."
export const codeCopyButton = [
  StateField.define<DecorationSet>({
    create: decorate,
    update: (value, transaction) =>
      transaction.docChanged || transaction.selection
        ? decorate(transaction.state)
        : value,
    provide: (field) => EditorView.decorations.from(field),
  }),
  EditorView.theme({
    '.cm-code-copy': {
      position: 'absolute',
      insetInlineEnd: '12px',
      zIndex: '2',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      inlineSize: '30px',
      blockSize: '30px',
      marginBlockStart: '2px',
      padding: '0',
      border: '1px solid var(--internal-border-color, rgb(0 0 0 / 10%))',
      borderRadius: '8px',
      background: 'var(--editor-background-color)',
      color: 'var(--muted-text-color, currentColor)',
      cursor: 'pointer',
    },
    '.cm-code-copy:hover': { color: 'var(--text-color, currentColor)' },
  }),
];
