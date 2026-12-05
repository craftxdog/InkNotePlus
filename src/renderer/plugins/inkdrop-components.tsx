import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';

// The components Inkdrop hands to plugins through
// `inkdrop.components.getComponentClass('Dialog' | 'Modal' | 'Button')`, with
// Inkdrop 6's markup (`.modal-container` > `.modal-content`, `.ui.button`), so
// plugin styles written for Inkdrop apply. inkdrop-plugins.css styles them
// with Inkdrop's theme variables.

const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ');

export interface ModalProps {
  visible?: boolean;
  className?: string;
  autofocus?: boolean;
  onBackdropClick?: () => void;
  onEscKeyDown?: () => void;
  onDismiss?: () => void;
  children?: ReactNode;
}

function ModalFrame({
  visible,
  className,
  autofocus,
  onBackdropClick,
  onEscKeyDown,
  onDismiss,
  children,
  dialog,
}: ModalProps & { dialog: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const escape = useRef<(() => void) | undefined>(undefined);
  escape.current = onEscKeyDown ?? onDismiss;
  useEffect(() => {
    if (visible && autofocus) box.current?.focus();
  }, [visible, autofocus]);
  // Inkdrop closes a modal on Escape wherever the focus is: clicking or
  // dragging a diagram can move it out of the box. Inside the box, keyDown
  // below handles it first and stops it here.
  useEffect(() => {
    if (!visible) return;
    const listener = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !escape.current) return;
      event.stopPropagation();
      escape.current();
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [visible]);
  if (!visible) return null;
  const backdrop = (event: MouseEvent) => {
    if (event.target === event.currentTarget)
      (onBackdropClick ?? onDismiss)?.();
  };
  const keyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    const close = onEscKeyDown ?? onDismiss;
    if (!close) return;
    event.stopPropagation();
    close();
  };
  return (
    // A Modal takes the plugin's class on the container; a Dialog, on its box.
    <div
      className={cx(
        'modal-container inkdrop-plugin-modal',
        dialog ? 'dialog-container' : className,
      )}
      onClick={backdrop}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        data-shortcut-input
        className={cx('modal-content', dialog && 'dialog', dialog && className)}
        onKeyDown={keyDown}
      >
        {children}
      </div>
    </div>
  );
}

const part =
  (name: string) =>
  ({ className, children }: { className?: string; children?: ReactNode }) => (
    <div className={cx(name, className)}>{children}</div>
  );

export function Modal(props: ModalProps) {
  return <ModalFrame {...props} dialog={false} />;
}

export const Dialog = Object.assign(
  (props: ModalProps) => <ModalFrame autofocus {...props} dialog />,
  {
    Title: part('dialog-title header'),
    Content: part('dialog-content content'),
    Actions: part('dialog-actions actions'),
  },
);

// Inline icons for the names plugins use with Button's `icon`.
const icons: Record<string, string> = {
  close: 'M4 4l8 8M12 4l-8 8',
  expand: 'M3 7V3h4M13 7V3H9M3 9v4h4M13 9v4H9',
  compress: 'M7 3v4H3M9 3v4h4M7 13V9H3M9 13V9h4',
  'zoom in': 'M7 4v6M4 7h6M11 11l3 3M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10z',
  'zoom out': 'M4 7h6M11 11l3 3M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10z',
  plus: 'M8 3v10M3 8h10',
  minus: 'M3 8h10',
  refresh: 'M13 8a5 5 0 1 1-1.5-3.5M13 3v3h-3',
  undo: 'M3 7h7a3 3 0 0 1 0 6H6M3 7l3-3M3 7l3 3',
  copy: 'M5 5h8v8H5zM3 11V3h8',
  download: 'M8 2v8M5 7l3 3 3-3M3 13h10',
  check: 'M3 8l3 3 7-7',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: string;
  tooltip?: string;
  primary?: boolean;
  basic?: boolean;
  active?: boolean;
}

export function Button({
  icon,
  tooltip,
  primary,
  basic,
  active,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const path = icon ? icons[icon] : undefined;
  return (
    <button
      type={type}
      title={tooltip}
      aria-label={tooltip}
      {...rest}
      className={cx(
        'ui',
        primary && 'primary',
        basic && 'basic',
        active && 'active',
        icon && !children && 'icon',
        'button',
        className,
      )}
    >
      {icon &&
        (path ? (
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d={path}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <i className={`${icon} icon`} aria-hidden="true" />
        ))}
      {children}
    </button>
  );
}

/** The classes registered for every plugin, under Inkdrop's names. */
export const inkdropComponents = { Dialog, Modal, Button } as const;
