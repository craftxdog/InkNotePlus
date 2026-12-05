import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  createLucideIcon,
  Grid2x2Check,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  type LucideIcon,
} from 'lucide-react';
import { Fragment } from 'react';
import { tableCommands } from '../editor/table-editor';
import { IconButton } from './icon-button';

type TableCommand = keyof typeof tableCommands;

// Lucide has no "delete row/column" glyphs; these follow its 24px grid and
// stroke so they sit with the rest of the set, like Inkdrop's.
const DeleteRow = createLucideIcon('delete-row', [
  [
    'path',
    { d: 'M21 13V8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h8', key: 'r' },
  ],
  ['path', { d: 'm16 16 5 5', key: 'a' }],
  ['path', { d: 'm21 16-5 5', key: 'b' }],
]);
const DeleteColumn = createLucideIcon('delete-column', [
  [
    'path',
    {
      d: 'M14 13V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4',
      key: 'c',
    },
  ],
  ['path', { d: 'm16 16 5 5', key: 'a' }],
  ['path', { d: 'm21 16-5 5', key: 'b' }],
]);

const groups: [TableCommand, string, LucideIcon][][] = [
  [['table-editor:format', 'Formatear tabla', Grid2x2Check]],
  [
    ['table-editor:align-left', 'Alinear a la izquierda', TextAlignStart],
    ['table-editor:align-center', 'Centrar columna', TextAlignCenter],
    ['table-editor:align-right', 'Alinear a la derecha', TextAlignEnd],
    ['table-editor:align-none', 'Quitar alineación', TextAlignJustify],
  ],
  [
    [
      'table-editor:insert-row-above',
      'Insertar fila arriba',
      BetweenHorizontalStart,
    ],
    ['table-editor:insert-row', 'Insertar fila abajo', BetweenHorizontalEnd],
    [
      'table-editor:insert-column-left',
      'Insertar columna a la izquierda',
      BetweenVerticalStart,
    ],
    [
      'table-editor:insert-column',
      'Insertar columna a la derecha',
      BetweenVerticalEnd,
    ],
  ],
  [
    ['table-editor:delete-row', 'Quitar fila', DeleteRow],
    ['table-editor:delete-column', 'Quitar columna', DeleteColumn],
  ],
];

export function TableToolbar({
  run,
}: {
  run: (command: TableCommand) => void;
}) {
  return (
    <div role="toolbar" aria-label="Tabla" className="table-toolbar">
      {groups.map((group, index) => (
        <Fragment key={group[0][0]}>
          {index > 0 && (
            <span
              role="separator"
              aria-orientation="vertical"
              className="table-toolbar-divider"
            />
          )}
          {group.map(([command, label, icon]) => (
            <IconButton
              key={command}
              icon={icon}
              label={label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(command)}
            />
          ))}
        </Fragment>
      ))}
    </div>
  );
}
