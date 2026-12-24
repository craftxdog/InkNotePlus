import { countTasks } from '../../shared/task-progress';
import { NoteListEmpty } from './note-list-empty';
import { relativeDate } from './relative-date';
import { toDoc } from '../plugins/plugin-broker';
import { inboxLabel } from '../../shared/library';
import { copyText } from '../editor/clipboard';
import {
  memo,
  useMemo,
  useEffect,
  useState,
  type DragEventHandler,
  type MouseEventHandler,
  type ComponentType,
} from 'react';
import {
  PanelLeft,
  SquarePen,
  Search,
  Pin,
  ArrowDown,
  ArrowUp,
  ListFilter,
  ClipboardCheck,
  Filter,
  Trash2,
  X,
} from 'lucide-react';
import {
  parseNoteSearch,
  searchHighlightTerms,
} from '../../shared/note-search';
import { HighlightedText } from './highlighted-text';
import { ContextMenu } from './context-menu';
import { builtinTemplates } from '../templates/builtin-templates';
import {
  ExtensionBoundary,
  UiSlot,
  usePluginComponent,
} from '../extensions/ui-slots';
import type { AppErrorCode, NoteProjection, NoteSort } from '../../shared/ipc';
import { useWorkspace } from '../state/workspace-context';
import { IconButton } from './icon-button';
import { TagBadge } from './tag-badge';
import { statusLabels, statusIcons } from './note-status';
import {
  endLibraryDrag,
  noteDragLinks,
  startLibraryDrag,
} from '../notebooks/library-drag';

const sortFields = [
  ['updated', 'Última modificación'],
  ['created', 'Fecha de creación'],
  ['title', 'Título'],
] as const;
const sortDirections = [
  ['asc', 'Ascendente'],
  ['desc', 'Descendente'],
] as const;

function TagFilterBar() {
  const tags = useWorkspace((state) => state.tagFilter);
  const toggle = useWorkspace((state) => state.toggleTagFilter);
  const setFilter = useWorkspace((state) => state.setTagFilter);
  if (!tags.length) return null;
  return (
    <div
      className="note-tag-filter"
      role="group"
      aria-label="Filtro de etiquetas"
    >
      {tags.map((tag) => (
        <button
          type="button"
          key={tag}
          aria-label={`Quitar filtro ${tag}`}
          title={`Quitar filtro ${tag}`}
          onClick={() => void toggle(tag)}
        >
          <TagBadge name={tag} />
          <X size={12} aria-hidden="true" />
        </button>
      ))}
      <button
        type="button"
        className="note-tag-filter-clear"
        onClick={() => void setFilter([])}
      >
        Limpiar filtro
      </button>
    </div>
  );
}

export function NoteList({
  onToggleSidebar,
  onOpenNote,
}: {
  onToggleSidebar: () => void;
  onOpenNote: () => void;
}) {
  const pluginView = usePluginComponent('CustomNoteListItemView') as
    | ComponentType<PluginNoteItem>
    | undefined;
  const notes = useWorkspace((state) => state.noteList.notes);
  const status = useWorkspace((state) => state.noteList.status);
  const error = useWorkspace((state) => state.noteList.errorCode);
  const creating = useWorkspace((state) => state.noteList.isCreating);
  const activeId = useWorkspace((state) => state.activeNoteId);
  const selectedIds = useWorkspace((state) => state.selectedNoteIds);
  const toggleSelection = useWorkspace((state) => state.toggleNoteSelection);
  const platform = useWorkspace((state) => state.platform);
  const select = useWorkspace((state) => state.selectNote);
  const openNoteAction = useWorkspace((state) => state.openNoteAction);
  const openNoteWindow = useWorkspace((state) => state.openNoteWindow);
  const setLibraryDialog = useWorkspace((state) => state.setLibraryDialog);
  const trashCount = useWorkspace((state) => state.library.trash);
  const pin = useWorkspace((state) => state.togglePin);
  const toggleTagFilter = useWorkspace((state) => state.toggleTagFilter);
  const setTagFilter = useWorkspace((state) => state.setTagFilter);
  const duplicate = useWorkspace((state) => state.duplicateNotes);
  const exportNotes = useWorkspace((state) => state.exportNotes);
  const query = useWorkspace((state) => state.searchQuery);
  const terms = searchHighlightTerms(query);
  const customize = useWorkspace((state) => state.customizeTemplate);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    ids: readonly string[];
    trashed: boolean;
    pinned: boolean;
  } | null>(null);
  const create = useWorkspace((state) => state.createNote);
  const navigation = useWorkspace((state) => state.navigation);
  const inTrash = navigation.type === 'trash';
  const books = useWorkspace((state) => state.library.notebooks);
  const total = useWorkspace((state) => state.library.matching);
  const hasMore = useWorkspace((state) => state.noteList.hasMore);
  const loadMore = useWorkspace((state) => state.loadMoreNotes);
  const title =
    navigation.type === 'all'
      ? 'Todas las notas'
      : navigation.type === 'templates'
        ? 'Plantillas'
        : navigation.type === 'trash'
          ? 'Papelera'
          : navigation.type === 'notebook'
            ? (books.find((book) => book.id === navigation.id)?.name ??
              inboxLabel)
            : navigation.type === 'status'
              ? statusLabels[navigation.status]
              : navigation.name;
  const sort = useWorkspace((state) => state.preferences.noteSort);
  const setSort = useWorkspace((state) => state.setNoteSort);
  const [sortField, sortDirection] = sort.split('-');
  // Inkdrop v6 shows the order as text under the search bar.
  const sortLabel =
    sortFields.find(([field]) => field === sortField)?.[1] ?? sortFields[0][1];
  const directionLabel =
    sortDirections.find(([direction]) => direction === sortDirection)?.[1] ??
    sortDirections[1][1];
  const DirectionIcon = sortDirection === 'asc' ? ArrowUp : ArrowDown;
  return (
    <section className="pane pane--note-list" aria-labelledby="note-list-title">
      <header className="note-list-header window-drag-region">
        <IconButton
          icon={PanelLeft}
          label="Mostrar u ocultar biblioteca"
          onClick={onToggleSidebar}
        />
        <h1 id="note-list-title" title={title}>
          {title}
        </h1>
        {inTrash ? (
          <IconButton
            icon={Trash2}
            label="Vaciar papelera"
            disabled={!trashCount}
            onClick={() => setLibraryDialog({ kind: 'empty' })}
          />
        ) : (
          <IconButton
            icon={SquarePen}
            label="Nueva nota"
            disabled={creating}
            onClick={() => {
              void create().then(onOpenNote);
            }}
          />
        )}
      </header>
      <div className="note-list-search">
        <NoteSearch />
      </div>
      <div className="note-list-sortbar">
        <details className="sort-menu">
          <summary
            aria-label={`Ordenar notas: ${sortLabel}, ${directionLabel.toLowerCase()}`}
          >
            <ListFilter size={14} aria-hidden="true" />
            <span>{sortLabel}</span>
            <DirectionIcon size={13} aria-hidden="true" />
          </summary>
          <div className="popover">
            {sortFields.map(([field, label]) => (
              <button
                type="button"
                key={field}
                aria-pressed={sortField === field}
                onClick={() =>
                  void setSort(
                    `${field}-${field === 'title' ? 'asc' : 'desc'}` as NoteSort,
                  )
                }
              >
                {label}
              </button>
            ))}
            <hr />
            {sortDirections.map(([direction, label]) => (
              <button
                type="button"
                key={direction}
                aria-pressed={sortDirection === direction}
                onClick={() =>
                  void setSort(`${sortField}-${direction}` as NoteSort)
                }
              >
                {label}
              </button>
            ))}
          </div>
        </details>
      </div>
      <TagFilterBar />
      <UiSlot
        name={
          navigation.type === 'trash' ? 'note-list-bar:trash' : 'note-list-bar'
        }
      />
      {status === 'loading' && (
        <p className="list-status" role="status">
          Cargando notas…
        </p>
      )}
      {error && (
        <p className="list-status list-error" role="alert">
          {errorMessage(error)}
        </p>
      )}
      {navigation.type === 'templates' && !query && (
        <details className="builtin-template-library">
          <summary>Plantillas incluidas</summary>
          {builtinTemplates.map((template) => (
            <button
              className="button"
              type="button"
              key={template.id}
              onClick={() => void customize(template)}
            >
              {template.title} · Personalizar
            </button>
          ))}
        </details>
      )}
      <ul
        className="note-items"
        aria-label="Resultados de notas"
        aria-busy={status === 'loading'}
      >
        {notes.map((note) => (
          <NoteListItem
            view={pluginView}
            key={note.id}
            note={note}
            active={note.id === activeId}
            selected={selectedIds.includes(note.id)}
            terms={terms}
            showCreated={sortField === 'created'}
            draggable={!inTrash}
            onDragStart={(event) => {
              const ids = selectedIds.includes(note.id)
                ? selectedIds
                : [note.id];
              startLibraryDrag(
                event,
                { kind: 'notes', ids },
                noteDragLinks(notes, ids),
              );
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.currentTarget.focus();
              const ids = selectedIds.includes(note.id)
                ? selectedIds
                : [note.id];
              if (ids.length === 1) select(note.id);
              setMenu({
                ids,
                x: event.clientX,
                y: event.clientY,
                trashed: note.deletedAt !== null,
                pinned: note.isPinned,
              });
            }}
            onSelect={(event) => {
              const multiSelect =
                platform === 'darwin' ? event.metaKey : event.ctrlKey;
              const tag =
                event.target instanceof Element
                  ? event.target
                      .closest('[data-filter-tag]')
                      ?.getAttribute('data-filter-tag')
                  : null;
              if (tag && !multiSelect) {
                void (event.altKey
                  ? setTagFilter([tag])
                  : toggleTagFilter(tag));
              } else if (multiSelect) {
                toggleSelection(note.id);
              } else {
                select(note.id);
                onOpenNote();
              }
            }}
          />
        ))}
        {notes.length === 0 && status !== 'loading' && (
          <li className="empty-list-state">
            <NoteListEmpty onOpenNote={onOpenNote} />
          </li>
        )}
        {hasMore && (
          <li className="load-more-notes">
            <button
              type="button"
              className="button"
              disabled={status === 'loading'}
              onClick={() => void loadMore()}
            >
              Cargar más notas
            </button>
          </li>
        )}
      </ul>
      <footer className="note-list-footer">
        {selectedIds.length > 1 ? (
          <button
            className="note-selection-count"
            type="button"
            onClick={onOpenNote}
          >
            {selectedIds.length} notas seleccionadas
          </button>
        ) : (
          <>
            {total} {total === 1 ? 'nota' : 'notas'}
            {hasMore ? ` · ${notes.length} cargadas` : ''}
          </>
        )}
      </footer>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          actions={
            menu.trashed
              ? [
                  {
                    label: 'Mover a notebook…',
                    run: () => openNoteAction('restore', menu.ids),
                  },
                  {
                    label: 'Eliminar definitivamente…',
                    run: () => openNoteAction('delete', menu.ids),
                  },
                ]
              : [
                  ...(menu.ids.length === 1
                    ? [
                        {
                          label: menu.pinned ? 'Desfijar nota' : 'Fijar nota',
                          run: pin,
                        },
                        {
                          label: 'Abrir en una ventana nueva',
                          run: () => void openNoteWindow(menu.ids[0]),
                        },
                        {
                          label: 'Copiar ID de la nota',
                          run: () => void copyText(menu.ids[0]),
                        },
                      ]
                    : []),
                  {
                    label: 'Mover a notebook…',
                    run: () => openNoteAction('move-notes', menu.ids),
                  },
                  {
                    label: 'Etiquetar…',
                    run: () => openNoteAction('tag-notes', menu.ids),
                  },
                  {
                    label: 'Cambiar estado…',
                    run: () => openNoteAction('status-notes', menu.ids),
                  },
                  {
                    label:
                      menu.ids.length === 1
                        ? 'Duplicar nota'
                        : `Duplicar ${menu.ids.length} notas`,
                    run: () => void duplicate(menu.ids),
                  },
                  ...(['markdown', 'html'] as const).map((format) => ({
                    label: `Exportar a ${format === 'html' ? 'HTML' : 'Markdown'}…`,
                    run: () =>
                      void exportNotes({
                        format,
                        scope: { kind: 'notes', ids: [...menu.ids] },
                      }),
                  })),
                  {
                    label: 'Mover a papelera',
                    run: () => openNoteAction('trash', menu.ids),
                  },
                ]
          }
        />
      )}
    </section>
  );
}

function NoteSearch() {
  const navigation = useWorkspace((state) => state.navigation);
  const query = useWorkspace((state) => state.searchQuery);
  const search = useWorkspace((state) => state.setSearchQuery);
  const global = useWorkspace((state) => state.searchGlobal);
  const setGlobal = useWorkspace((state) => state.setSearchGlobal);
  const [input, setInput] = useState(query);
  useEffect(() => setInput(query), [query, navigation]);
  useEffect(() => {
    if (input.trim() === query) return;
    const timer = window.setTimeout(() => {
      void search(input);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [input, query, search]);
  return (
    <form
      className="search-form"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        void search(input);
      }}
    >
      <button
        type="button"
        className="search-scope-toggle"
        aria-label={
          global ? 'Buscar en toda la biblioteca' : 'Filtrar esta vista'
        }
        title={
          global
            ? 'Cambiar a filtro de esta vista'
            : 'Cambiar a búsqueda global'
        }
        aria-pressed={global}
        onClick={() => void setGlobal(!global)}
      >
        {global ? <Search size={16} /> : <Filter size={16} />}
      </button>
      <label className="visually-hidden" htmlFor="note-search">
        Buscar notas
      </label>
      <input
        id="note-search"
        type="search"
        placeholder={global ? 'Buscar en toda la biblioteca' : 'Filtrar notas'}
        maxLength={512}
        title="book:, tag:, status:, title:, body:, frases entre comillas y exclusiones con -"
        aria-invalid={!!query && !parseNoteSearch(query).valid}
        autoComplete="off"
        value={input}
        onChange={(event) => setInput(event.target.value)}
      />
    </form>
  );
}

interface PluginNoteItem {
  note: Record<string, unknown>;
  active: boolean;
  focused: boolean;
  listSortKey: 'createdAt' | 'updatedAt';
}

const NoteListItem = memo(function NoteListItem({
  note,
  active,
  selected,
  onSelect,
  terms,
  showCreated,
  view: PluginView,
  draggable,
  onDragStart,
  onContextMenu,
}: {
  note: NoteProjection;
  active: boolean;
  selected: boolean;
  onSelect: MouseEventHandler<HTMLButtonElement>;
  terms: string[];
  showCreated: boolean;
  /** A plugin's own look for the row, such as simple-note-list. */
  view?: ComponentType<PluginNoteItem>;
  draggable: boolean;
  onDragStart: DragEventHandler<HTMLButtonElement>;
  onContextMenu: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const noteStatus = note.metadata?.status ?? 'none';
  const StatusIcon = statusIcons[noteStatus];
  const excerpt = note.body.replaceAll(/\s+/g, ' ').trim();
  const tasks = useMemo(() => countTasks(note.body), [note.body]);
  const date = showCreated ? note.createdAt : note.updatedAt;
  return (
    <li>
      <button
        className="note-list-item"
        type="button"
        data-active={active || selected}
        aria-pressed={selected || undefined}
        aria-current={active ? 'true' : undefined}
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={endLibraryDrag}
        onClick={onSelect}
        onContextMenu={onContextMenu}
      >
        {PluginView ? (
          <ExtensionBoundary>
            <PluginView
              note={{
                ...toDoc(note),
                numOfTasks: tasks.total,
                numOfCheckedTasks: tasks.completed,
              }}
              active={active || selected}
              focused={active}
              listSortKey={showCreated ? 'createdAt' : 'updatedAt'}
            />
          </ExtensionBoundary>
        ) : (
          <>
            <strong className="note-row-title">
              {note.isPinned && (
                <Pin size={14} className="pin-icon" aria-label="Fijada" />
              )}
              {noteStatus !== 'none' && (
                <StatusIcon
                  size={14}
                  className={`status-${noteStatus}`}
                  aria-hidden="true"
                />
              )}
              <HighlightedText
                text={note.title || 'Nota sin título'}
                terms={terms}
              />
            </strong>
            <span className="note-row-metadata">
              <time dateTime={date} title={new Date(date).toLocaleString()}>
                {relativeDate(date)}
              </time>
              {tasks.total > 0 && (
                <span className="task-summary">
                  <ClipboardCheck size={12} />
                  <progress
                    max={tasks.total}
                    value={tasks.completed}
                    aria-label="Progreso de tareas"
                  />
                  {tasks.completed} de {tasks.total}
                </span>
              )}
              {note.metadata?.tags.map((tag) => (
                <span
                  key={tag}
                  data-filter-tag={tag}
                  title={`Filtrar por ${tag}`}
                >
                  <TagBadge name={tag} />
                </span>
              ))}
            </span>
            <span className="note-list-item-excerpt">
              <HighlightedText text={excerpt.slice(0, 160)} terms={terms} />
            </span>
          </>
        )}
      </button>
    </li>
  );
});

function errorMessage(code: AppErrorCode) {
  switch (code) {
    case 'invalid_input':
      return 'La búsqueda no es válida.';
    case 'not_found':
      return 'La nota ya no está disponible.';
    case 'conflict':
      return 'La nota cambió en otra vista. Tus cambios siguen en el borrador.';
    case 'unavailable':
      return 'No se pudo cargar esta vista.';
  }
}
