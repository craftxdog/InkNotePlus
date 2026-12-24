import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  Link,
  Share2,
  TextQuote,
  type LucideIcon,
} from 'lucide-react';
import { noteMarkdownLink } from '../../shared/note-link';
import type { ShareNoteInput } from '../../shared/transfer';
import { copyText } from '../editor/clipboard';
import { useWorkspace } from '../state/workspace-context';

/** What the open note can be shared as, without exporting a file first. */
export function ShareActions({
  disabled = false,
  onBusy,
}: {
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const note = useWorkspace((state) => state.document);
  const platform = useWorkspace((state) => state.platform);
  const shareNote = useWorkspace((state) => state.transfer.shareNote);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ label: string; ok: boolean }>();
  const run = async (label: string, action: () => Promise<boolean>) => {
    setBusy(true);
    onBusy?.(true);
    const ok = await action().catch(() => false);
    setBusy(false);
    onBusy?.(false);
    setResult({ label, ok });
  };
  const share = async (as: ShareNoteInput['as']) =>
    !!note.noteId && (await shareNote({ id: note.noteId, as })).ok;
  const item = (
    label: string,
    Icon: LucideIcon,
    action: () => Promise<boolean>,
  ) => {
    const done = result?.label === label;
    return (
      <button
        type="button"
        disabled={busy || disabled}
        onClick={() => void run(label, action)}
      >
        {done && result.ok ? <Check size={16} /> : <Icon size={16} />}
        {done && !result.ok ? 'No se pudo completar' : label}
      </button>
    );
  };
  return (
    <>
      {platform === 'darwin' && (
        <>
          {item('Compartir texto…', Share2, () => share('text'))}
          {item('Compartir como PDF…', FileDown, () => share('pdf'))}
          <hr />
        </>
      )}
      {item('Copiar con formato', TextQuote, () => share('formatted-copy'))}
      {item('Copiar Markdown', Copy, () =>
        copyText(note.title ? `# ${note.title}\n\n${note.body}` : note.body),
      )}
      {item('Copiar enlace a la nota', Link, () =>
        copyText(noteMarkdownLink({ id: note.noteId!, title: note.title })),
      )}
    </>
  );
}

/** The actions behind their own button in the bar over the note. */
export function ShareMenu({ disabled }: { disabled: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const busy = useRef(false);
  const [open, setOpen] = useState(false);
  const close = () => {
    if (menu.current) menu.current.open = false;
  };
  return (
    <details
      ref={menu}
      className="editor-share"
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onBlur={(event) => {
        // A busy item loses focus while it is disabled; keep the menu open.
        if (!busy.current && !event.currentTarget.contains(event.relatedTarget))
          close();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.stopPropagation();
        close();
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary
        aria-label="Compartir nota"
        title="Compartir nota"
        aria-disabled={disabled}
        onClick={(event) => {
          if (disabled) event.preventDefault();
        }}
      >
        <Share2 size={18} strokeWidth={1.6} />
      </summary>
      {/* The popover takes focus so Safari-style clicks do not close it. */}
      <div className="popover" tabIndex={-1}>
        {/* A new list each time forgets the marks of the last visit. */}
        <ShareActions
          key={String(open)}
          onBusy={(value) => {
            busy.current = value;
          }}
        />
      </div>
    </details>
  );
}
