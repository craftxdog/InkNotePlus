import { useEffect, useMemo, useRef } from 'react';
import { editorRegistry } from '../plugins/editor-registry';
import {
  Annotation,
  Compartment,
  EditorState,
  Prec,
  type ChangeDesc,
  type Extension,
} from '@codemirror/state';
import type { Preferences } from '../../shared/preferences';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  crosshairCursor,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  isolateHistory,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  syntaxTree,
  syntaxHighlighting,
} from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { javascript } from '@codemirror/lang-javascript';
import { codeLanguages } from './code-languages';
import { tokenHighlighter } from './token-highlighter';
import { minimalTextChange } from './markdown-source-map';
import { lineWrappingExtension } from './line-wrapping';
import { githubAlertDecorations } from './github-alert-decorations';
import { indentMarkdown, outdentMarkdown } from './list-indentation';
import { tableCommands, tableEditing } from './table-editor';
import { markdownCompletion } from './markdown-completion';
import type { VimAction } from './vim-mode';
import {
  imageToolbar,
  selectionToolbar,
  tableToolbar,
} from './selection-toolbar';
import { codeCopyButton } from './code-copy';
import { searchPanel } from './search-panel';
import type { CompletionSource } from '@codemirror/autocomplete';
import { markdownTabKeys } from '../../shared/editor-keybindings';
import { importableImageType } from '../../shared/images';
import { pasteLinkOverSelection } from './link-paste';
import { linkPasteMenu, pasteUrlAtCursor } from './link-paste-menu';
import { aiSuggestion, type AiSuggestionOptions } from './ai-suggestion';

const externalChange = Annotation.define<boolean>();

export function MarkdownEditor({
  value,
  nonce,
  onChange,
  onView,
  onUpdate,
  preferences,
  onImageFiles,
  onInsertImage,
  onVimAction,
  onFloatingToolbar,
  onTableToolbar,
  onImageToolbar,
  noteLinks,
  fetchLinkTitle,
  aiSuggest,
}: {
  value: string;
  nonce: string;
  onChange: (value: string) => void;
  onView: (view: EditorView | null) => void;
  onUpdate?: (selectionChanged: boolean, changes: ChangeDesc) => void;
  preferences: Preferences;
  onImageFiles?: (files: File[]) => void;
  onInsertImage?: () => void;
  onVimAction?: (action: VimAction, argument?: string) => void;
  onFloatingToolbar?: (element: HTMLElement | null) => void;
  onTableToolbar?: (element: HTMLElement | null) => void;
  onImageToolbar?: (element: HTMLElement | null) => void;
  noteLinks?: CompletionSource;
  fetchLinkTitle?: (url: string) => Promise<string | null>;
  aiSuggest?: AiSuggestionOptions['suggest'];
}) {
  const container = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const callbacks = useRef({
    onChange,
    onView,
    onUpdate,
    onImageFiles,
    onInsertImage,
    onVimAction,
    onFloatingToolbar,
    onTableToolbar,
    onImageToolbar,
    noteLinks,
    fetchLinkTitle,
    linkTitleFetch: preferences.linkTitleFetch,
    aiSuggest,
    aiAuto: preferences.aiEnabled && preferences.aiSuggestMode === 'auto',
  });
  callbacks.current = {
    onChange,
    onView,
    onUpdate,
    onImageFiles,
    onInsertImage,
    onVimAction,
    onFloatingToolbar,
    onTableToolbar,
    onImageToolbar,
    noteLinks,
    fetchLinkTitle,
    linkTitleFetch: preferences.linkTitleFetch,
    aiSuggest,
    aiAuto: preferences.aiEnabled && preferences.aiSuggestMode === 'auto',
  };
  const initialValue = useRef(value);
  const settings = useRef(new Compartment()).current;
  const keyboard = useRef(new Compartment()).current;
  const floating = useMemo(
    () =>
      selectionToolbar((element) =>
        callbacks.current.onFloatingToolbar?.(element),
      ),
    [],
  );
  const tables = useMemo(
    () =>
      tableToolbar((element) => callbacks.current.onTableToolbar?.(element)),
    [],
  );
  const images = useMemo(
    () =>
      imageToolbar((element) => callbacks.current.onImageToolbar?.(element)),
    [],
  );
  const initialSettings = useRef(preferences);
  useEffect(() => {
    if (!container.current) return;
    const view = new EditorView({
      parent: container.current,
      state: EditorState.create({
        doc: initialValue.current,
        extensions: [
          EditorView.cspNonce.of(nonce),
          EditorState.allowMultipleSelections.of(true),
          rectangularSelection(),
          crosshairCursor(),
          keyboard.of([]),
          settings.of(
            editorSettings(initialSettings.current, floating, images),
          ),
          // Extensions that Inkdrop plugins add with editor:add-extension.
          editorRegistry.extension(),
          EditorView.theme({
            '&': {
              height: '100%',
              backgroundColor: 'var(--editor-background-color)',
              color: 'var(--editor-foreground-color)',
            },
            '&.cm-focused': { outline: 'none' },
            '.cm-scroller': {
              overflow: 'auto',
              fontFamily:
                'var(--editor-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
              fontSize: 'var(--editor-font-size, 14px)',
              lineHeight: 'var(--editor-line-height, 1.6)',
            },
            '.cm-content': {
              padding: '12px 0',
              caretColor: 'var(--editor-caret-color)',
            },
            '.cm-line': { padding: '0 12px' },
            '.cm-gutters': {
              backgroundColor: 'var(--editor-gutter-background-color)',
              color: 'var(--editor-gutter-color)',
              border: 'none',
              borderRight: 'var(--editor-gutter-border-right)',
            },
            '.cm-activeLineGutter': {
              backgroundColor:
                'var(--editor-active-line-gutter-background-color)',
            },
            '.cm-activeLine': {
              backgroundColor: 'var(--editor-active-line-background-color)',
            },
            '.cm-cursor': { borderLeftColor: 'var(--editor-caret-color)' },
            // Match the selection layer's base-theme specificity. A dark page
            // must not inherit CodeMirror's opaque light-theme selection.
            // https://github.com/codemirror/view/blob/main/src/theme.ts
            '&.cm-editor > .cm-scroller > .cm-selectionLayer .cm-selectionBackground':
              {
                backgroundColor: 'var(--editor-selection-background)',
              },
            '&.cm-editor.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground':
              {
                backgroundColor: 'var(--editor-focused-selection-background)',
              },
            '.cm-foldGutter': { width: '12px' },
            // The search card floats over the text instead of pushing it down.
            ':root:not([data-find-bar="fixed"]) & .cm-panels-top:has(> .cm-search)':
              {
                position: 'absolute',
                insetInline: '12px 18px',
                top: '10px',
                zIndex: 300,
                border: 'none',
                backgroundColor: 'transparent',
                pointerEvents: 'none',
              },
            '.cm-panels-top': { borderBottom: 'none' },
            '.cm-searchMatch': {
              borderRadius: '3px',
              backgroundColor:
                'color-mix(in srgb, var(--primary-color) 28%, transparent)',
            },
            '.cm-searchMatch.cm-searchMatch-selected': {
              backgroundColor:
                'color-mix(in srgb, var(--primary-color) 55%, transparent)',
            },
            '.cm-tooltip': {
              backgroundColor: 'var(--popup-background)',
              color: 'var(--text-color)',
              border: 'var(--popup-border)',
              boxShadow: 'var(--popup-box-shadow)',
              borderRadius: 'var(--popup-border-radius)',
            },
            '.cm-tooltip-autocomplete > ul': {
              fontFamily: 'var(--page-font)',
            },
            '.cm-tooltip-autocomplete > ul > li[aria-selected="true"]': {
              backgroundColor: 'var(--note-list-view-item-selected-background)',
              color: 'var(--text-color)',
            },
          }),
          history(),
          EditorView.domEventHandlers({
            paste(event, editor) {
              const files = [...(event.clipboardData?.files ?? [])].filter(
                (file) => importableImageType.test(file.type),
              );
              if (!files.length || !callbacks.current.onImageFiles) {
                const text = event.clipboardData?.getData('text/plain') ?? '';
                if (
                  !pasteLinkOverSelection(editor, text) &&
                  !pasteUrlAtCursor(editor, text)
                )
                  return false;
                event.preventDefault();
                return true;
              }
              event.preventDefault();
              callbacks.current.onImageFiles(files);
              return true;
            },
            drop(event, editor) {
              const files = [...(event.dataTransfer?.files ?? [])].filter(
                (file) => importableImageType.test(file.type),
              );
              if (!files.length || !callbacks.current.onImageFiles)
                return false;
              event.preventDefault();
              const position = editor.posAtCoords({
                x: event.clientX,
                y: event.clientY,
              });
              if (position !== null)
                editor.dispatch({ selection: { anchor: position } });
              callbacks.current.onImageFiles(files);
              return true;
            },
          }),
          searchPanel,
          bracketMatching(),
          tableEditing,
          aiSuggestion({
            suggest: (input) =>
              callbacks.current.aiSuggest?.(input) ?? {
                result: Promise.resolve({ text: '' }),
                cancel: () => {},
              },
            isAuto: () => callbacks.current.aiAuto,
          }),
          linkPasteMenu({
            fetchTitle: (url) =>
              callbacks.current.fetchLinkTitle?.(url) ?? Promise.resolve(null),
            autoFetch: () => callbacks.current.linkTitleFetch,
          }),
          tables,
          codeCopyButton,
          Prec.high(
            keymap.of([
              {
                key: 'Tab',
                run: tableCommands['table-editor:next-cell'],
                shift: tableCommands['table-editor:previous-cell'],
              },
              { key: 'Enter', run: tableCommands['table-editor:next-row'] },
              { key: 'Escape', run: tableCommands['table-editor:escape'] },
            ]),
          ),
          markdown({
            base: markdownLanguage,
            codeLanguages,
          }),
          javascript({ typescript: true }).support,
          markdownCompletion({
            insertImage: () => callbacks.current.onInsertImage,
            noteLinks: (context) =>
              callbacks.current.noteLinks?.(context) ?? null,
          }),
          syntaxHighlighting(tokenHighlighter),
          githubAlertDecorations,
          keymap.of([
            { key: 'Mod-]', run: indentMarkdown },
            { key: 'Mod-[', run: outdentMarkdown },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged ||
              update.selectionSet ||
              update.startState.field(tableEditing) !==
                update.state.field(tableEditing) ||
              syntaxTree(update.startState) !== syntaxTree(update.state) ||
              update.geometryChanged ||
              update.viewportChanged
            )
              callbacks.current.onUpdate?.(
                update.docChanged || update.selectionSet,
                update.changes,
              );
            if (
              update.docChanged &&
              !update.transactions.some((transaction) =>
                transaction.annotation(externalChange),
              )
            )
              callbacks.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    callbacks.current.onView(view);
    editorRegistry.loaded(view);
    return () => {
      editorRegistry.unloaded(view);
      callbacks.current.onView(null);
      viewRef.current = null;
      view.destroy();
    };
  }, [nonce, settings, keyboard, floating, tables, images]);
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (preferences.keyboardMode === 'standard') {
      view.dispatch({ effects: keyboard.reconfigure([]) });
      return;
    }
    let live = true;
    void import('./vim-mode').then(({ vimMode }) => {
      if (live)
        view.dispatch({
          effects: keyboard.reconfigure(
            vimMode((action, argument) =>
              callbacks.current.onVimAction?.(action, argument),
            ),
          ),
        });
    });
    return () => {
      live = false;
    };
  }, [keyboard, nonce, preferences.keyboardMode]);
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: settings.reconfigure(
        editorSettings(preferences, floating, images),
      ),
    });
  }, [
    settings,
    floating,
    images,
    preferences.lineNumbers,
    preferences.lineWrapping,
    preferences.wrapTables,
    preferences.readableLineLength,
    preferences.keybindings,
    preferences.activeLine,
    preferences.dimInactiveLines,
    preferences.steadyCaret,
    preferences.spellcheck,
    preferences.showToolbar,
    preferences.toolbarPlacement,
  ]);
  useEffect(() => {
    const view = viewRef.current;
    const normalized = view?.state.toText(value).toString();
    if (
      view &&
      normalized !== undefined &&
      view.state.doc.toString() !== normalized
    )
      view.dispatch({
        changes: minimalTextChange(view.state.doc.toString(), normalized),
        annotations: [externalChange.of(true), isolateHistory.of('full')],
      });
  }, [value]);
  return <div className="markdown-editor" ref={container} />;
}

// Focus on the paragraph being written. The rest returns when the editor loses
// focus, so the note stays readable.
const dimInactiveLines = EditorView.theme({
  '.cm-line': { transition: 'opacity 150ms ease' },
  '&.cm-focused .cm-line:not(.cm-activeLine)': { opacity: '0.4' },
});

function editorSettings(
  preferences: Preferences,
  floating: Extension,
  images: Extension,
) {
  const keepsTab = (command: keyof typeof markdownTabKeys) =>
    (preferences.keybindings.find((entry) => entry.command === command)
      ?.keystroke ?? markdownTabKeys[command]) === markdownTabKeys[command];
  return [
    keymap.of([
      ...(keepsTab('editor:indent-more')
        ? [{ key: 'Tab', run: indentMarkdown }]
        : []),
      ...(keepsTab('editor:indent-less')
        ? [{ key: 'Shift-Tab', run: outdentMarkdown }]
        : []),
    ]),
    ...(preferences.lineNumbers
      ? [lineNumbers(), highlightActiveLineGutter()]
      : []),
    foldGutter(),
    drawSelection({ cursorBlinkRate: preferences.steadyCaret ? 0 : 1200 }),
    ...(preferences.activeLine || preferences.dimInactiveLines
      ? [highlightActiveLine()]
      : []),
    ...(preferences.dimInactiveLines ? [dimInactiveLines] : []),
    lineWrappingExtension(preferences.lineWrapping, preferences.wrapTables),
    ...(preferences.readableLineLength
      ? [
          EditorView.theme({
            '.cm-content': {
              maxInlineSize: 'var(--inknote-editor-readable-width, 1024px)',
            },
          }),
        ]
      : []),
    // Hiding the bar only hides the fixed one: its actions float instead.
    ...(!preferences.showToolbar || preferences.toolbarPlacement === 'floating'
      ? [floating]
      : []),
    ...(preferences.showToolbar ? [] : [images]),
    EditorView.contentAttributes.of({
      'aria-label': 'Contenido Markdown de la nota',
      spellcheck: String(preferences.spellcheck),
    }),
  ];
}
