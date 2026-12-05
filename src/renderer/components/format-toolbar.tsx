import {
  Bold,
  Code,
  CodeXml,
  Hash,
  Highlighter,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Megaphone,
  Quote,
  Strikethrough,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import { Fragment } from 'react';
import { IconButton } from './icon-button';

export type FormatCommand =
  | 'ai:assistant'
  | 'core:toggle-heading-2'
  | 'core:strong'
  | 'core:emphasize'
  | 'core:strikethrough'
  | 'core:toggle-inline-mark-tag'
  | 'core:insert-link'
  | 'core:toggle-inline-code'
  | 'core:toggle-code-block'
  | 'core:toggle-bulleted-list'
  | 'core:toggle-numbered-list'
  | 'core:toggle-task-list'
  | 'core:toggle-blockquote'
  | 'core:toggle-alert';

type Button = [FormatCommand, string, LucideIcon];

// The same groups and order as Inkdrop v6's floating toolbar.
const groups: Button[][] = [
  [['ai:assistant', 'Asistente de IA', WandSparkles]],
  [
    ['core:toggle-heading-2', 'Encabezado', Hash],
    ['core:strong', 'Negrita', Bold],
    ['core:emphasize', 'Cursiva', Italic],
    ['core:strikethrough', 'Tachado', Strikethrough],
    ['core:toggle-inline-mark-tag', 'Resaltar', Highlighter],
    ['core:insert-link', 'Enlace', Link],
  ],
  [
    ['core:toggle-inline-code', 'Código', Code],
    ['core:toggle-code-block', 'Bloque de código', CodeXml],
  ],
  [
    ['core:toggle-bulleted-list', 'Lista con viñetas', List],
    ['core:toggle-numbered-list', 'Lista numerada', ListOrdered],
    ['core:toggle-task-list', 'Lista de tareas', ListChecks],
    ['core:toggle-blockquote', 'Cita', Quote],
    ['core:toggle-alert', 'Alerta', Megaphone],
  ],
];

export function FormatToolbar({
  run,
  ai,
  disabled = false,
  focusable = true,
}: {
  run: (command: FormatCommand) => void;
  /** Show the AI assistant button (only while AI is on). */
  ai: boolean;
  disabled?: boolean;
  focusable?: boolean;
}) {
  const visible = ai ? groups : groups.slice(1);
  return (
    <>
      {visible.map((group, index) => (
        <Fragment key={group[0][0]}>
          {index > 0 && (
            <span
              role="separator"
              aria-orientation="vertical"
              className="toolbar-divider"
            />
          )}
          {group.map(([command, label, icon]) => (
            <IconButton
              key={command}
              icon={icon}
              label={label}
              disabled={disabled}
              tabIndex={focusable ? undefined : -1}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(command)}
            />
          ))}
        </Fragment>
      ))}
    </>
  );
}
