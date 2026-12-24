import type { ReactNode } from 'react';
import { ClipboardCheck, Pin, TriangleAlert } from 'lucide-react';
import type { NoteStatus } from '../../shared/note-metadata';
import { NoteStatusIcon as StatusIcon } from '../components/note-status';
import { relativeDate } from '../components/relative-date';
import { TagBadge } from '../components/tag-badge';

// The pieces Inkdrop gives a plugin to draw its own note list items
// (`CustomNoteListItemView`), with Inkdrop's class names for its styles.

const classes = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(' ');

const part = (name: string) =>
  function LayoutPart({ children }: { children?: ReactNode }) {
    return <span className={name}>{children}</span>;
  };

// InkNote's own row handles clicks, dragging and menus, so the handlers a
// plugin passes to the layout are left out: they would run the action twice.
const NoteListItemLayout = Object.assign(
  function NoteListItemLayout({
    className,
    active,
    children,
  }: {
    className?: string;
    active?: boolean;
    children?: ReactNode;
  }) {
    return (
      <span
        className={classes(
          'note-list-item-view',
          active && 'active',
          className,
        )}
      >
        <span className="content">{children}</span>
      </span>
    );
  },
  {
    Header: part('header'),
    Description: part('description'),
    Meta: part('meta'),
    Date: part('date'),
  },
);

const statusFor = (status: string | undefined): NoteStatus =>
  status === 'onHold' ? 'onhold' : ((status as NoteStatus) ?? 'none');

function StreamlineIcon({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const Icon = name.startsWith('pin') ? Pin : TriangleAlert;
  return <Icon size={12} className={className} aria-hidden="true" />;
}

export const noteListComponents = {
  NoteListItemLayout,
  StreamlineIcon,
  NoteStatusIcon({ status }: { status?: string }) {
    const value = statusFor(status);
    return value === 'none' ? null : <StatusIcon status={value} size={13} />;
  },
  HighlightedText: ({ children }: { children?: ReactNode }) => children,
  TaskProgressView: ({
    numOfTasks,
    numOfCheckedTasks,
  }: {
    numOfTasks: number;
    numOfCheckedTasks: number;
  }) => (
    <span className="task-progress-view">
      <ClipboardCheck size={11} aria-hidden="true" />
      <progress
        max={numOfTasks}
        value={numOfCheckedTasks}
        aria-label="Progreso de tareas"
      />{' '}
      {numOfCheckedTasks} de {numOfTasks}
    </span>
  ),
  TagList: ({ tagIds = [] }: { tagIds?: readonly string[] }) => (
    <span className="tag-list">
      {tagIds.map((id) => {
        const name = id.replace(/^tag:/, '');
        return (
          <span key={name} className="tag-label" data-filter-tag={name}>
            <TagBadge name={name} />
          </span>
        );
      })}
    </span>
  ),
  RelativeDateTime: ({ value }: { value: number | string }) => (
    <time>{relativeDate(new Date(value).toISOString())}</time>
  ),
  // InkNote has no shared notes, search excerpts by highlight or notebook
  // labels in its list. The names exist so the plugin's view can render.
  NoteListItemSummaryView: () => null,
  NoteListItemShareStatusView: () => null,
  NoteListItemNotebookLabel: () => null,
};
