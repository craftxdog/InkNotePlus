import { useInterfacePreferences } from './use-interface-preferences';
import {
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense,
  type CSSProperties,
} from 'react';
import { useWorkspace } from '../state/workspace-context';
import { resolveShellLayout } from '../layout/shell-layout';
import { Sidebar } from './sidebar';
import { NoteList } from './note-list';
import { DocumentWorkspace } from './document-workspace';
import { PanelDivider } from './panel-divider';
import { SettingsDialog } from './settings-dialog';
import { NotebookDialog } from './notebook-dialog';
import { CommandPalette } from './command-palette';
import { ImageViewer } from './image-viewer';
import { NoteRevisionsDialog } from './note-revisions-dialog';
import { UiSlot } from '../extensions/ui-slots';
import { PluginHost } from '../plugins/plugin-host';
import { LibraryActionDialog } from './library-action-dialog';
import { SelectedNotesPanel } from './note-trash-actions';
const TemplatePicker = lazy(() => import('./template-picker'));
const AiAssistantDialog = lazy(() => import('./ai-assistant-dialog'));
const GithubSnippetDialog = lazy(() => import('./github-snippet-dialog'));

export function AppShell() {
  const layout = useWorkspace((state) => state.mainLayout);
  const preferences = useWorkspace((state) => state.preferences);
  const update = useWorkspace((state) => state.updatePreferences);
  const toggleWorkspaceSidebar = useWorkspace((state) => state.toggleSidebar);
  const drawer = useWorkspace((state) => state.sidebarDrawerOpen);
  const setDrawer = useWorkspace((state) => state.setSidebarDrawerOpen);
  const settingsOpen = useWorkspace((state) => state.settingsOpen);
  const notebookDialogOpen = useWorkspace((state) => state.notebookDialogOpen);
  const templatePickerOpen = useWorkspace((state) => state.templatePickerOpen);
  const aiAssistant = useWorkspace((state) => state.aiAssistant);
  const noteWindow = useWorkspace((state) => state.noteWindow);
  const githubSnippetOpen = useWorkspace((state) => state.githubSnippetOpen);
  const commandPaletteOpen = useWorkspace((state) => state.commandPaletteOpen);
  const libraryDialog = useWorkspace((state) => state.libraryDialog);
  const imageViewer = useWorkspace((state) => state.imageViewer);
  const revisionsOpen = useWorkspace((state) => state.revisionsOpen);
  const multipleNotes = useWorkspace(
    (state) => state.selectedNoteIds.length > 1,
  );
  const platform = useWorkspace((state) => state.platform);
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1280);
  const [sidebarWidth, setSidebarWidth] = useState(preferences.sidebarWidth);
  const [noteListWidth, setNoteListWidth] = useState(preferences.noteListWidth);
  const [compactPane, setCompactPane] = useState<'notes' | 'editor'>('notes');
  useEffect(
    () => setSidebarWidth(preferences.sidebarWidth),
    [preferences.sidebarWidth],
  );
  useEffect(
    () => setNoteListWidth(preferences.noteListWidth),
    [preferences.noteListWidth],
  );
  useEffect(() => {
    if (!root.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  const resolved = resolveShellLayout(
    width,
    { ...preferences, sidebarWidth, noteListWidth },
    layout,
  );
  useEffect(() => {
    if (resolved.sidebarFits && !layout.distractionFreeEnabled && drawer)
      setDrawer(false);
  }, [resolved.sidebarFits, layout.distractionFreeEnabled, drawer, setDrawer]);
  const showSidebar = resolved.sidebar || drawer;
  const showList =
    resolved.list ||
    (resolved.compact &&
      !layout.distractionFreeEnabled &&
      compactPane === 'notes');
  const showEditor =
    !resolved.compact ||
    layout.distractionFreeEnabled ||
    compactPane === 'editor';
  // Only a narrow window hides the list behind the editor; elsewhere the
  // list is on screen and a button to show it would be noise.
  const showNotes = resolved.compact
    ? () => setCompactPane('notes')
    : undefined;
  const toggleSidebar = () => {
    toggleWorkspaceSidebar(width);
  };
  useInterfacePreferences(preferences);
  return (
    <div
      ref={root}
      className="inknote-shell"
      data-layout={resolved.layout}
      data-inknote-canvas="ready"
      data-platform={platform}
      data-sidebar-visible={showSidebar}
      data-sidebar-drawer={drawer && !resolved.sidebar}
      data-list-visible={showList}
      data-editor-visible={showEditor}
      style={
        {
          '--sidebar-width': `${sidebarWidth}px`,
          '--note-list-width': `${noteListWidth}px`,
          '--editor-font-family': preferences.editorFontFamily || undefined,
          '--editor-font-size': `${preferences.editorFontSize}px`,
          '--inknote-editor-readable-width': `${preferences.readableWidth}px`,
          '--editor-line-height': preferences.editorLineHeight,
          '--preview-font-family': preferences.previewFontFamily || undefined,
          '--preview-font-size': `${preferences.previewFontSize}px`,
          '--mde-preview-line-height': preferences.previewLineHeight,
        } as CSSProperties
      }
    >
      {drawer && !resolved.sidebar && (
        <button
          className="drawer-backdrop"
          aria-label="Cerrar biblioteca"
          onClick={() => setDrawer(false)}
        />
      )}
      <UiSlot
        name={
          layout.distractionFreeEnabled
            ? 'main:distraction-free'
            : resolved.sidebar
              ? 'main:full'
              : 'main:slim'
        }
      />
      <Sidebar
        drawer={drawer && !resolved.sidebar}
        onClose={() => setDrawer(false)}
        onNavigate={() => {
          setDrawer(false);
          setCompactPane('notes');
        }}
      />
      {resolved.sidebar && (
        <PanelDivider
          label="Anchura de biblioteca"
          width={sidebarWidth}
          min={160}
          max={Math.min(400, width - noteListWidth - 322)}
          onChange={setSidebarWidth}
          onCommit={(value) => {
            void update({ sidebarWidth: value });
          }}
        />
      )}
      <NoteList
        onToggleSidebar={toggleSidebar}
        onOpenNote={() => setCompactPane('editor')}
      />
      {resolved.list && (
        <PanelDivider
          label="Anchura de lista"
          width={noteListWidth}
          min={220}
          max={Math.min(
            480,
            width - (resolved.sidebar ? sidebarWidth : 0) - 322,
          )}
          onChange={setNoteListWidth}
          onCommit={(value) => {
            void update({ noteListWidth: value });
          }}
        />
      )}
      {multipleNotes ? (
        <SelectedNotesPanel onShowNotes={showNotes} />
      ) : (
        <DocumentWorkspace
          onShowNotes={showNotes}
          onToggleSidebar={toggleSidebar}
        />
      )}
      <div className="modal-layout">
        {settingsOpen && <SettingsDialog />}
        {notebookDialogOpen && <NotebookDialog />}
        {commandPaletteOpen && <CommandPalette />}
        {imageViewer && <ImageViewer {...imageViewer} />}
        {revisionsOpen && <NoteRevisionsDialog />}
        {libraryDialog && (
          <LibraryActionDialog
            key={libraryDialog.kind}
            request={libraryDialog}
          />
        )}
        <UiSlot name="modal" />
        {!noteWindow && <PluginHost />}
        {templatePickerOpen && (
          <Suspense fallback={null}>
            <TemplatePicker />
          </Suspense>
        )}
        {aiAssistant && (
          <Suspense fallback={null}>
            <AiAssistantDialog />
          </Suspense>
        )}
        {githubSnippetOpen && (
          <Suspense fallback={null}>
            <GithubSnippetDialog />
          </Suspense>
        )}
      </div>
    </div>
  );
}
