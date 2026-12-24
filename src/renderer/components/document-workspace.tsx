import { aiErrorMessages } from '../ai/messages';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import type { EditorView } from '@codemirror/view';
import type { Text } from '@codemirror/state';
import {
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Minimize2,
  PanelLeft,
  Pencil,
  Columns2,
  Eye,
  MoreVertical,
  Save,
  BookOpen,
  Pin,
  Trash2,
  RotateCcw,
  Files,
  History,
  ListTree,
  Copy,
  ImagePlus,
  FileCode,
  FileText,
  FileDown,
  Printer,
} from 'lucide-react';
import {
  imageAtCursor,
  imageWidths,
  resizeCurrentImage,
} from '../editor/image-dimensions';
import {
  insertManagedImages,
  type ImageImportError,
} from '../editor/image-insertion';
import { useWorkspace, useWorkspaceStore } from '../state/workspace-context';
import { MarkdownEditor } from '../editor/markdown-editor';
import { MarkdownPreview } from '../editor/markdown-preview';
import { editorCommands } from '../editor/editor-commands';
import { tableCommands } from '../editor/table-editor';
import { TableToolbar } from './table-toolbar';
import { FormatToolbar } from './format-toolbar';
import { resolveShortcutCommand } from '../../shared/keybindings';
import { executeShortcut } from '../shortcuts';
import { noteLinkCompletion } from '../editor/note-link-completion';
import { IconButton } from './icon-button';
import { TagBadge } from './tag-badge';
import { TagInput } from './tag-input';
import { StatusPicker } from './status-picker';
import { CommitRange } from './commit-range';
import { createScrollSync } from '../editor/scroll-sync';
import { connectEditorSession } from '../editor/editor-session';
import { NotebookPicker } from './notebook-picker';
import { UiSlot } from '../extensions/ui-slots';
import { NoteTrashActions } from './note-trash-actions';
import { NoteOutlinePanel } from './note-outline-panel';
import { EmptyState } from './empty-state';
import { ShareActions, ShareMenu } from './share-menu';
import { PreviewFindBar } from './preview-find-bar';
import {
  jumpToNoteLine,
  jumpToSourceAt,
  previewLineAtTop,
} from '../editor/note-navigation';
import { sourceAtTextPoint } from '../editor/preview-source-position';
import type { ExportNoteInput } from '../../shared/transfer';
import { maxNoteTags, maxTagLength } from '../../shared/tags';

const exportActions = [
  { format: 'markdown', label: 'Exportar Markdown…', icon: FileText },
  { format: 'html', label: 'Exportar HTML…', icon: FileCode },
  { format: 'pdf', label: 'Exportar PDF…', icon: FileDown },
  { format: 'print', label: 'Imprimir…', icon: Printer },
] as const;

export function DocumentWorkspace({
  onShowNotes,
  onToggleSidebar,
}: {
  /** Shown only when the note list is hidden behind the editor. */
  onShowNotes?: () => void;
  onToggleSidebar: () => void;
}) {
  const store = useWorkspaceStore();
  const noteLinks = useMemo(
    () => noteLinkCompletion(store.getState()),
    [store],
  );
  const draft = useWorkspace((state) => state.document);
  const nonce = useWorkspace((state) => state.styleNonce);
  const preferences = useWorkspace((state) => state.preferences);
  const updatePreferences = useWorkspace((state) => state.updatePreferences);
  const notes = useWorkspace((state) => state.noteList.notes);
  const createNote = useWorkspace((state) => state.createNote);
  const openPalette = useWorkspace((state) => state.setCommandPaletteOpen);
  const isSaving = useWorkspace((state) => state.noteList.isSaving);
  const updateDraft = useWorkspace((state) => state.updateDraft);
  const save = useWorkspace((state) => state.saveDraft);
  const navigateHistory = useWorkspace((state) => state.navigateHistory);
  const history = useWorkspace((state) => state.noteHistory);
  const distraction = useWorkspace(
    (state) => state.mainLayout.distractionFreeEnabled,
  );
  const setDistraction = useWorkspace(
    (state) => state.setDistractionFreeEnabled,
  );
  const navigation = useWorkspace((state) => state.navigation);
  const openNoteAction = useWorkspace((state) => state.openNoteAction);
  const duplicateNotes = useWorkspace((state) => state.duplicateNotes);
  const outlineOpen = useWorkspace((state) => state.outlineOpen);
  const setOutlineOpen = useWorkspace((state) => state.setOutlineOpen);
  const previewFindOpen = useWorkspace((state) => state.previewFindOpen);
  const setPreviewFindOpen = useWorkspace((state) => state.setPreviewFindOpen);
  const setRevisionsOpen = useWorkspace((state) => state.setRevisionsOpen);
  const [outlineLine, setOutlineLine] = useState(1);
  const importImage = useWorkspace((state) => state.importImage);
  const exportNote = useWorkspace((state) => state.transfer.exportNote);
  const view = useRef<EditorView | null>(null);
  const preview = useRef<HTMLElement>(null);
  const sync = useRef<ReturnType<typeof createScrollSync> | null>(null);
  const position = useRef<ReturnType<typeof connectEditorSession> | null>(null);
  const renderedBody = useRef<string | null>(null);
  const renderedDocument = useRef<Text | null>(null);
  const [splitRatio, setSplitRatio] = useState(preferences.splitRatio);
  const [imageSelected, setImageSelected] = useState(false);
  const [tableToolbarHost, setTableToolbarHost] = useState<HTMLElement | null>(
    null,
  );
  const [floatingToolbar, setFloatingToolbar] = useState<HTMLElement | null>(
    null,
  );
  const [imageToolbarHost, setImageToolbarHost] = useState<HTMLElement | null>(
    null,
  );
  const [imageError, setImageError] = useState<ImageImportError>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<{
    text: string;
    error: boolean;
  }>();
  async function runExport(format: ExportNoteInput['format']) {
    if (!draft.noteId || exporting) return;
    setExporting(true);
    setExportMessage(undefined);
    try {
      const result = await exportNote({ id: draft.noteId, format });
      if (!result.ok)
        setExportMessage({
          text:
            result.error.code === 'conflict'
              ? 'Guarda los cambios pendientes e inténtalo de nuevo.'
              : 'No se pudo exportar la nota.',
          error: true,
        });
      else if (result.data) {
        const { path, missingAttachments } = result.data;
        const exported = path
          ? `Nota exportada en ${path}`
          : 'Nota enviada a impresión';
        const missing = missingAttachments
          ? ` · Adjuntos sin recuperar (${missingAttachments})`
          : '';
        setExportMessage({ text: exported + missing, error: false });
      }
    } catch {
      setExportMessage({ text: 'No se pudo exportar la nota.', error: true });
    } finally {
      setExporting(false);
    }
  }
  const insertImage = async (files?: File[]) => {
    const editor = view.current;
    if (!editor) return;
    setImageError(null);
    const result = await insertManagedImages(
      editor,
      importImage,
      () => view.current === editor,
      files,
    );
    if (view.current === editor) {
      setImageError(result);
      editor.focus();
    }
  };
  useEffect(
    () => setSplitRatio(preferences.splitRatio),
    [preferences.splitRatio],
  );
  const index = notes.findIndex((note) => note.id === draft.noteId);
  const current = notes[index];
  const inTrash = navigation.type === 'trash';
  const words = useMemo(
    () => draft.body.match(/\S+/gu)?.length ?? 0,
    [draft.body],
  );
  const mode = preferences.editorMode;
  useLayoutEffect(() => {
    if (floatingToolbar || tableToolbarHost || imageToolbarHost)
      view.current?.requestMeasure();
  }, [floatingToolbar, tableToolbarHost, imageToolbarHost]);
  const renderFormatting = (floating: boolean) => (
    <FormatToolbar
      ai={preferences.aiEnabled}
      focusable={!floating}
      disabled={inTrash || mode === 'preview' || !nonce}
      run={(command) => {
        const editor = view.current;
        if (!editor) return;
        if (command === 'ai:assistant')
          executeShortcut(store, command, editor.contentDOM);
        else editorCommands[command](editor);
      }}
    />
  );
  const previewRendered = useCallback(
    (body: string) => {
      renderedBody.current = body;
      position.current?.previewRendered();
      const instance = view.current;
      // Match CodeMirror's actual immutable document, including LF/CRLF
      // normalization, rather than the last React render of the draft.
      renderedDocument.current =
        instance && instance.state.doc.eq(instance.state.toText(body))
          ? instance.state.doc
          : null;
      sync.current?.refresh(mode === 'split' && preferences.syncScroll, {
        beforePaint: true,
      });
    },
    [mode, preferences.syncScroll],
  );
  useEffect(() => {
    sync.current?.refresh(mode === 'split' && preferences.syncScroll);
  }, [draft.body, mode, splitRatio, preferences]);
  useEffect(() => {
    view.current?.requestMeasure();
  }, [mode, splitRatio]);
  // Double-clicking preview text moves the editor cursor to that letter.
  const previewDoubleClicked = (event: React.MouseEvent<HTMLElement>) => {
    const instance = view.current;
    const target = event.target as Element;
    if (
      !instance ||
      mode !== 'split' ||
      target.closest('a, button, input, img, select, textarea, label') ||
      !renderedDocument.current?.eq(instance.state.doc)
    )
      return;
    const caret = document.caretPositionFromPoint?.(
      event.clientX,
      event.clientY,
    );
    const position =
      caret && sourceAtTextPoint(instance, caret.offsetNode, caret.offset);
    if (position === null || position === undefined) return;
    window.getSelection()?.removeAllRanges();
    jumpToSourceAt(instance, position, event.clientY);
  };
  const followEditorLine = useCallback(() => {
    const instance = view.current;
    if (instance)
      setOutlineLine(
        instance.state.doc.lineAt(instance.state.selection.main.head).number,
      );
  }, []);
  useEffect(() => {
    if (!outlineOpen) return;
    const pane = preview.current;
    if (mode !== 'preview' || !pane) {
      followEditorLine();
      return;
    }
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setOutlineLine(previewLineAtTop(pane)),
      );
    };
    follow();
    pane.addEventListener('scroll', follow, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      pane.removeEventListener('scroll', follow);
    };
  }, [outlineOpen, mode, draft.noteId, followEditorLine]);
  const setMetadata = (patch: Partial<typeof draft.metadata>) => {
    updateDraft({ metadata: { ...draft.metadata, ...patch } });
  };
  const modeSwitchPlacement = preferences.editorModeSwitchPlacement;
  // One selector, shown in the top bar or as a vertical bar on the right edge
  // of the editor body: over the preview when it shows, else over the editor.
  const modeSwitch = (
    <div
      className={`editor-mode-switch${
        modeSwitchPlacement === 'side' ? ' editor-mode-switch--side' : ''
      }`}
      role="toolbar"
      aria-label="Modo del editor"
      aria-orientation={
        modeSwitchPlacement === 'side' ? 'vertical' : 'horizontal'
      }
    >
      <IconButton
        icon={Pencil}
        label="Sólo editor"
        active={mode === 'edit'}
        onClick={() => {
          void updatePreferences({ editorMode: 'edit' });
        }}
      />
      <IconButton
        icon={Columns2}
        label="Editor y vista previa"
        active={mode === 'split'}
        onClick={() => {
          void updatePreferences({ editorMode: 'split' });
        }}
      />
      <IconButton
        icon={Eye}
        label="Sólo vista previa"
        active={mode === 'preview'}
        onClick={() => {
          void updatePreferences({ editorMode: 'preview' });
        }}
      />
    </div>
  );
  return (
    <main
      // `editor` is Inkdrop's class; plugins such as narrow-tag measure it.
      className="editor-layout editor"
      aria-label="Editor"
      data-editor-mode={mode}
      data-mode-switch={preferences.editorModeSwitchPlacement}
      data-readable-width={preferences.readableLineLength}
      // Shares of the room a plugin's side panel leaves, not of the window.
      style={
        {
          '--editor-share': `${splitRatio}fr`,
          '--preview-share': `${100 - splitRatio}fr`,
        } as CSSProperties
      }
    >
      <header className="editor-topbar window-drag-region">
        <div className="editor-navigation">
          {onShowNotes && (
            <IconButton
              icon={PanelLeft}
              label="Mostrar lista de notas"
              onClick={() => {
                onShowNotes();
                if (distraction) setDistraction(false);
              }}
            />
          )}
          <IconButton
            icon={distraction ? Minimize2 : Maximize2}
            label={
              distraction ? 'Salir de modo concentración' : 'Modo concentración'
            }
            active={distraction}
            onClick={() => setDistraction(!distraction)}
          />
          <IconButton
            icon={ArrowLeft}
            label="Nota anterior"
            disabled={history.index <= 0}
            onClick={() => void navigateHistory(-1)}
          />
          <IconButton
            icon={ArrowRight}
            label="Nota siguiente"
            disabled={
              history.index < 0 || history.index >= history.ids.length - 1
            }
            onClick={() => void navigateHistory(1)}
          />
        </div>
        {modeSwitchPlacement === 'top' && modeSwitch}
        <div className="editor-actions">
          <IconButton
            icon={ListTree}
            label="Esquema de la nota"
            active={outlineOpen}
            disabled={!draft.noteId}
            onClick={() => setOutlineOpen(!outlineOpen)}
          />
          <IconButton
            icon={Save}
            label="Guardar"
            disabled={!draft.isDirty || isSaving || inTrash}
            onClick={() => {
              void save();
            }}
          />
          {preferences.showShareButton && (
            <ShareMenu disabled={!draft.noteId || inTrash} />
          )}
          <details className="editor-more">
            <summary aria-label="Más acciones" title="Más acciones">
              <MoreVertical size={20} />
            </summary>
            <div className="popover">
              <UiSlot name="editor-drawer-menu" />
              <button
                type="button"
                disabled={!draft.noteId || inTrash}
                onClick={() => {
                  updateDraft({ isPinned: !draft.isPinned });
                  void save();
                }}
              >
                <Pin size={16} />
                {draft.isPinned ? 'Desfijar nota' : 'Fijar nota'}
              </button>
              <button
                type="button"
                disabled={!draft.noteId || inTrash}
                onClick={(event) => {
                  const menu = event.currentTarget.closest('details');
                  if (menu) menu.open = false;
                  if (draft.noteId) void duplicateNotes([draft.noteId]);
                }}
              >
                <Copy size={16} />
                Duplicar nota
              </button>
              <button
                type="button"
                disabled={!draft.noteId || inTrash}
                onClick={(event) => {
                  const menu = event.currentTarget.closest('details');
                  if (menu) menu.open = false;
                  setRevisionsOpen(true);
                }}
              >
                <History size={16} />
                Historial de revisiones
              </button>
              <button
                type="button"
                disabled={!draft.noteId || inTrash}
                onClick={() => {
                  setMetadata({ isTemplate: !draft.metadata.isTemplate });
                  void save();
                }}
              >
                <Files size={16} />
                {draft.metadata.isTemplate
                  ? 'Quitar de plantillas'
                  : 'Usar como plantilla'}
              </button>
              {inTrash ? (
                <>
                  <button
                    type="button"
                    disabled={!draft.noteId}
                    onClick={() => openNoteAction('restore')}
                  >
                    <RotateCcw size={16} />
                    Mover a notebook…
                  </button>
                  <button
                    type="button"
                    disabled={!draft.noteId}
                    onClick={() => openNoteAction('delete')}
                  >
                    <Trash2 size={16} />
                    Eliminar definitivamente…
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!draft.noteId}
                  onClick={() => openNoteAction('trash')}
                >
                  <Trash2 size={16} />
                  Mover a papelera
                </button>
              )}
              {!preferences.showShareButton && (
                <ShareActions disabled={!draft.noteId || inTrash} />
              )}
              {exportActions.map(({ format, label, icon: Icon }) => (
                <button
                  key={format}
                  type="button"
                  disabled={!draft.noteId || exporting}
                  onClick={(event) => {
                    const menu = event.currentTarget.closest('details');
                    menu?.querySelector('summary')?.focus();
                    if (menu) menu.open = false;
                    void runExport(format);
                  }}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
              {current && (
                <div className="note-info">
                  Creada: {new Date(current.createdAt).toLocaleString()}
                  <br />
                  Modificada: {new Date(current.updatedAt).toLocaleString()}
                </div>
              )}
            </div>
          </details>
        </div>
      </header>
      {draft.noteId ? (
        <>
          <input
            className="document-title-input"
            type="text"
            aria-label="Título de la nota"
            placeholder="Nota sin título"
            disabled={inTrash}
            value={draft.title}
            onChange={(event) => updateDraft({ title: event.target.value })}
            onKeyDown={(event) => {
              if (
                event.key === 'ArrowDown' &&
                event.currentTarget.selectionEnd === draft.title.length
              ) {
                event.preventDefault();
                executeShortcut(
                  store,
                  'editor:focus-and-go-doc-start',
                  event.currentTarget,
                );
                return;
              }
              if (
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === 's'
              ) {
                event.preventDefault();
                void save();
              }
            }}
          />
          <EditorMetadata disabled={inTrash} />
          {inTrash && <NoteTrashActions inTrash />}
          <UiSlot name="editor-header" />
          <UiSlot name="editor-meta" />
          <div
            className="editor-toolbar"
            hidden={!preferences.showToolbar}
            role="toolbar"
            aria-label="Formato Markdown"
          >
            {preferences.toolbarPlacement === 'fixed' &&
              renderFormatting(false)}
            <IconButton
              icon={ImagePlus}
              label="Insertar imagen"
              disabled={inTrash || mode === 'preview' || !nonce}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (view.current)
                  editorCommands['core:insert-image'](view.current);
              }}
            />
            {imageSelected && (
              <label className="image-size-control">
                Tamaño de imagen
                <select
                  aria-label="Tamaño de imagen"
                  value=""
                  onChange={(event) => {
                    if (view.current)
                      resizeCurrentImage(
                        view.current,
                        event.target.value as '' | '30%' | '50%' | '100%',
                      );
                  }}
                >
                  <option value="" disabled>
                    Elegir tamaño
                  </option>
                  <option value="auto">Automático</option>
                  <option value="30%">Pequeña · 30%</option>
                  <option value="50%">Mitad · 50%</option>
                  <option value="100%">Completa · 100%</option>
                </select>
              </label>
            )}
            <span className="toolbar-spacer" />
            <UiSlot name="editor-toolbar" />
            <label
              className="split-ratio-control"
              title="Reparto editor y preview"
            >
              <Columns2 size={14} />
              <CommitRange
                label="Reparto editor y vista previa"
                min={20}
                max={80}
                value={preferences.splitRatio}
                onPreview={setSplitRatio}
                onCommit={(value) => {
                  void updatePreferences({
                    splitRatio: value,
                  });
                }}
              />
            </label>
          </div>
          {imageError && (
            <div className="image-error" role="alert">
              {imageError === 'changed'
                ? 'El texto seleccionado cambió durante la importación. Vuelve a insertar la imagen.'
                : 'No se pudo importar la imagen. Usa PNG, JPEG, GIF o WebP de hasta 5 MB y 16 megapíxeles.'}
            </div>
          )}
          {(exporting || exportMessage) && (
            <div
              className={
                exportMessage?.error
                  ? 'image-error'
                  : 'transfer-message editor-export-status'
              }
              role={exportMessage?.error ? 'alert' : 'status'}
            >
              {exporting ? 'Preparando nota…' : exportMessage?.text}
            </div>
          )}
          <div className="editor-body">
            <UiSlot name="mde" />
            {modeSwitchPlacement === 'side' && modeSwitch}
            <section className="pane pane--editor" aria-label="Edición de nota">
              {nonce && !inTrash ? (
                <MarkdownEditor
                  key={draft.noteId}
                  value={draft.body}
                  nonce={nonce}
                  preferences={preferences}
                  onChange={(body) => updateDraft({ body })}
                  onImageFiles={(files) => void insertImage(files)}
                  onInsertImage={() => void insertImage()}
                  onFloatingToolbar={setFloatingToolbar}
                  onTableToolbar={setTableToolbarHost}
                  onImageToolbar={setImageToolbarHost}
                  noteLinks={noteLinks}
                  fetchLinkTitle={store.getState().fetchLinkTitle}
                  aiSuggest={(input) => {
                    const requestId = crypto.randomUUID();
                    const state = store.getState();
                    return {
                      cancel: () => void state.cancelAi(requestId),
                      result: state
                        .runAi({ requestId, kind: 'continue', ...input })
                        .then((response) =>
                          !response.ok
                            ? { error: aiErrorMessages.failed }
                            : response.data.status === 'ok'
                              ? { text: response.data.text }
                              : {
                                  error: aiErrorMessages[response.data.status],
                                },
                        ),
                    };
                  }}
                  onVimAction={(action, argument) => {
                    const aliases = {
                      write: 'core:save-note',
                      next: 'core:open-next-note',
                      prev: 'core:open-prev-note',
                      preview: 'view:toggle-preview',
                      'side-by-side': 'view:toggle-side-by-side',
                    } as const;
                    const command =
                      action === 'cmd'
                        ? resolveShortcutCommand(argument)
                        : aliases[action];
                    if (command)
                      executeShortcut(
                        store,
                        command,
                        view.current?.contentDOM ?? null,
                      );
                  }}
                  onView={(instance) => {
                    sync.current?.destroy();
                    sync.current = null;
                    position.current?.destroy();
                    position.current = null;
                    view.current = instance;
                    const body = renderedBody.current;
                    renderedDocument.current =
                      instance &&
                      body !== null &&
                      instance.state.doc.eq(instance.state.toText(body))
                        ? instance.state.doc
                        : null;
                    setImageSelected(
                      !!instance && !!imageAtCursor(instance.state),
                    );
                    // Bind to the actual view lifecycle, including StrictMode's replay.
                    if (instance && preview.current) {
                      position.current = connectEditorSession(
                        instance,
                        preview.current,
                        draft.noteId!,
                        localStorage,
                      );
                      sync.current = createScrollSync(
                        instance,
                        preview.current,
                        // Commands can change and restore text before React
                        // commits a deferred preview. Equal immutable documents
                        // are current even when their references differ.
                        () =>
                          renderedDocument.current?.eq(instance.state.doc) ??
                          false,
                      );
                      sync.current.refresh(
                        mode === 'split' && preferences.syncScroll,
                      );
                    }
                  }}
                  onUpdate={(selectionChanged, changes) => {
                    position.current?.schedule();
                    sync.current?.editorChanged(selectionChanged, changes);
                    if (view.current) {
                      setImageSelected(!!imageAtCursor(view.current.state));
                      if (store.getState().outlineOpen && mode !== 'preview')
                        followEditorLine();
                    }
                  }}
                />
              ) : (
                <div className="editor-loading">
                  {inTrash
                    ? 'Restaura la nota para editarla.'
                    : 'Preparando editor…'}
                </div>
              )}
            </section>
            <aside
              ref={preview}
              className="pane pane--preview mde-preview-container"
              aria-label="Vista previa"
              tabIndex={-1}
              onDoubleClick={previewDoubleClicked}
            >
              <MarkdownPreview
                body={draft.body}
                readOnly={inTrash}
                onRendered={previewRendered}
              />
            </aside>
            <div className="mde-side-panels">
              <UiSlot name="mde-side" />
            </div>
            {previewFindOpen && mode !== 'edit' && preview.current && (
              <PreviewFindBar
                pane={preview.current}
                onReveal={() => sync.current?.previewNavigated()}
                onClose={() => {
                  setPreviewFindOpen(false);
                  preview.current?.focus();
                }}
              />
            )}
            {outlineOpen && (
              <NoteOutlinePanel
                body={draft.body}
                currentLine={outlineLine}
                onJump={jumpToNoteLine}
                onClose={() => setOutlineOpen(false)}
              />
            )}
          </div>
          {tableToolbarHost &&
            mode !== 'preview' &&
            createPortal(
              <TableToolbar
                run={(command) => {
                  const editor = view.current;
                  if (editor && tableCommands[command](editor)) editor.focus();
                }}
              />,
              tableToolbarHost,
            )}
          {imageToolbarHost &&
            mode !== 'preview' &&
            createPortal(
              <div
                role="toolbar"
                aria-label="Tamaño de imagen"
                className="image-toolbar"
              >
                {imageWidths.map((width) => (
                  <button
                    key={width}
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      if (view.current) resizeCurrentImage(view.current, width);
                    }}
                  >
                    {width === 'auto' ? 'Automático' : width}
                  </button>
                ))}
              </div>,
              imageToolbarHost,
            )}
          {floatingToolbar &&
            mode !== 'preview' &&
            createPortal(
              <div role="toolbar" aria-label="Formato de la selección">
                {renderFormatting(true)}
              </div>,
              floatingToolbar,
            )}
          <footer
            className="editor-statusbar"
            hidden={!preferences.showStatusBar}
          >
            <span>{draft.body.length.toLocaleString()} caracteres</span>
            <span>{words} palabras</span>
            <span>{Math.max(1, Math.round(words / 220))} min de lectura</span>
            <span>Markdown</span>
            <UiSlot name="editor-status-bar" />
            <span className="editor-save-state" role="status">
              {isSaving
                ? 'Guardando…'
                : draft.isDirty
                  ? 'Autoguardado pendiente'
                  : 'Guardado localmente'}
            </span>
          </footer>
        </>
      ) : (
        <div className="workspace-empty">
          <EmptyState
            icon={BookOpen}
            size="large"
            title="Tu espacio de escritura"
            actions={
              <>
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => void createNote()}
                >
                  Nueva nota
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => openPalette(true)}
                >
                  Buscar o ir a…
                </button>
                {onShowNotes && (
                  <button
                    type="button"
                    className="button"
                    onClick={onToggleSidebar}
                  >
                    Abrir biblioteca
                  </button>
                )}
              </>
            }
          >
            Selecciona una nota de la lista o empieza una nueva.
          </EmptyState>
        </div>
      )}
      <UiSlot name="editor" />
      <UiSlot name="editor-floating-actions" />
    </main>
  );
}

function EditorMetadata({ disabled }: { disabled: boolean }) {
  const noteId = useWorkspace((state) => state.document.noteId);
  const metadata = useWorkspace((state) => state.document.metadata);
  const update = useWorkspace((state) => state.updateDraft);
  const books = useWorkspace((state) => state.library.notebooks);
  const knownTags = useWorkspace((state) => state.library.tags);
  const addTag = (name: string) => {
    if (!metadata.tags.includes(name) && metadata.tags.length < maxNoteTags)
      update({ metadata: { ...metadata, tags: [...metadata.tags, name] } });
  };
  return (
    <div className="editor-meta">
      <NotebookPicker
        key={noteId}
        notebooks={books}
        value={metadata.notebookId}
        disabled={disabled}
        onChange={(notebookId) =>
          update({ metadata: { ...metadata, notebookId } })
        }
      />
      <StatusPicker
        key={`status-${noteId}`}
        value={metadata.status}
        disabled={disabled}
        onChange={(status) => update({ metadata: { ...metadata, status } })}
      />
      <div className="editor-tags">
        {metadata.tags.map((name) => (
          <button
            key={name}
            type="button"
            className="remove-tag"
            disabled={disabled}
            title={`Quitar etiqueta ${name}`}
            onClick={() =>
              update({
                metadata: {
                  ...metadata,
                  tags: metadata.tags.filter((value) => value !== name),
                },
              })
            }
          >
            <TagBadge name={name} />
          </button>
        ))}
        <TagInput
          known={knownTags.map((tag) => tag.name)}
          applied={metadata.tags}
          disabled={disabled || metadata.tags.length >= maxNoteTags}
          maxLength={maxTagLength}
          onAdd={addTag}
        />
      </div>
    </div>
  );
}
