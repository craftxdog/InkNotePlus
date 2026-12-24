import { useMemo, useState, type MouseEvent } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import type { LibrarySnapshot } from '../../shared/library';
import { useWorkspace } from '../state/workspace-context';
import { Modal } from './modal';
import { tagColor, tagColorStyle } from './tag-badge';

type Tag = LibrarySnapshot['tags'][number];

const byUse = (a: Tag, b: Tag) =>
  b.count - a.count || a.name.localeCompare(b.name);
const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name);
const matching = (tags: readonly Tag[], query: string) => {
  const term = query.trim().toLocaleLowerCase();
  return term
    ? tags.filter(({ name }) => name.toLocaleLowerCase().includes(term))
    : tags;
};

/** The most used tags, plus the ones in use so they never disappear. */
export function shortTagList(
  tags: readonly Tag[],
  inUse: readonly string[],
  limit: number,
): readonly Tag[] {
  if (!limit || tags.length <= limit) return tags;
  const top = tags.toSorted(byUse).slice(0, limit);
  return [
    ...top,
    ...tags.filter((tag) => inUse.includes(tag.name) && !top.includes(tag)),
  ];
}

interface TagListProps {
  onSelect: (name: string) => void;
  onMenu: (event: MouseEvent<HTMLElement>, name: string) => void;
}

export function SidebarTags({
  query,
  onSelect,
  onMenu,
}: TagListProps & {
  /** Text of the section's filter, or null while it is closed. */
  query: string | null;
}) {
  const tags = useWorkspace((state) => state.library.tags);
  const counts = useWorkspace((state) => state.preferences.showNoteCounts);
  const limit = useWorkspace((state) => state.preferences.sidebarTagLimit);
  const navigation = useWorkspace((state) => state.navigation);
  const tagFilter = useWorkspace((state) => state.tagFilter);
  const [open, setOpen] = useState(false);
  const active = navigation.type === 'tag' ? navigation.name : null;
  const searching = !!query?.trim();
  const shown = searching
    ? matching(tags, query!)
    : shortTagList(tags, active ? [active, ...tagFilter] : tagFilter, limit);
  if (!tags.length) return <p className="sidebar-empty-state">Sin etiquetas</p>;
  return (
    <>
      {shown.map((tag) => (
        <button
          key={tag.name}
          type="button"
          className="navigation-item"
          data-active={tag.name === active}
          onClick={() => onSelect(tag.name)}
          onContextMenu={(event) => onMenu(event, tag.name)}
        >
          <TagDot tag={tag} />
          <span className="navigation-label">{tag.name}</span>
          {counts && <span className="navigation-count">{tag.count}</span>}
        </button>
      ))}
      {searching && !shown.length && (
        <p className="sidebar-empty-state">Ninguna etiqueta coincide</p>
      )}
      {!searching && limit > 0 && tags.length > limit && (
        <button
          type="button"
          className="navigation-item sidebar-all-tags"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />
          <span className="navigation-label">Ver todas</span>
          <span className="navigation-count">{tags.length}</span>
        </button>
      )}
      {open && (
        <TagBrowser
          tags={tags}
          active={active}
          onClose={() => setOpen(false)}
          onSelect={(name) => {
            setOpen(false);
            onSelect(name);
          }}
        />
      )}
    </>
  );
}

function TagDot({ tag }: { tag: Tag }) {
  const color = tag.color ?? tagColor(tag.name);
  return (
    <span
      className={`tag-dot tag-color-${color}`}
      style={tagColorStyle(color)}
    />
  );
}

function TagBrowser({
  tags,
  active,
  onSelect,
  onClose,
}: Pick<TagListProps, 'onSelect'> & {
  tags: readonly Tag[];
  active: string | null;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<'use' | 'name'>('use');
  const shown = useMemo(
    () => matching(tags, query).toSorted(order === 'use' ? byUse : byName),
    [tags, query, order],
  );
  return (
    <Modal title="Etiquetas" className="tag-browser" onClose={onClose}>
      <form
        className="tag-browser-controls"
        onSubmit={(event) => {
          event.preventDefault();
          if (shown.length) onSelect(shown[0].name);
        }}
      >
        <label className="settings-search">
          <Search size={15} aria-hidden="true" />
          <input
            autoFocus
            type="search"
            aria-label="Buscar en todas las etiquetas"
            placeholder="Buscar etiquetas…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="Ordenar etiquetas"
          value={order}
          onChange={(event) =>
            setOrder(event.target.value === 'name' ? 'name' : 'use')
          }
        >
          <option value="use">Más usadas</option>
          <option value="name">Nombre</option>
        </select>
      </form>
      {shown.length ? (
        <ul className="tag-browser-list">
          {shown.map((tag) => (
            <li key={tag.name}>
              <button
                type="button"
                aria-current={tag.name === active || undefined}
                onClick={() => onSelect(tag.name)}
              >
                <TagDot tag={tag} />
                <span>{tag.name}</span>
                <small>{tag.count}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tag-browser-empty">
          Ninguna etiqueta coincide con «{query}».
        </p>
      )}
    </Modal>
  );
}
