import { useState, useRef, type KeyboardEvent } from 'react';
import {
  Settings2,
  Type,
  Eye,
  Palette,
  Keyboard,
  Search,
  Check,
  Calculator,
  Workflow,
  Activity,
  Archive,
  Plug,
  Puzzle,
  RefreshCw,
  Download,
} from 'lucide-react';
import { useWorkspace } from '../state/workspace-context';
import { ThemeSettings } from './theme-settings';
import {
  accentColorSchema,
  type EditorMode,
  type Preferences,
} from '../../shared/preferences';
import { accentColors } from './use-interface-preferences';
import { Modal } from './modal';
import { CommitRange } from './commit-range';
import { SettingGroup, FontField, LineHeight } from './settings-controls';
import { Keybindings, KeymapFileStatus } from './keybindings-settings';
import { BackupSettings } from './backup-settings';
import { ActivitySettings } from './activity-settings';
import { SyncSettings } from './sync-settings';
import { PluginSettings } from './plugin-settings';
import { IntegrationSettings } from './integration-settings';
import { AiSettings, GithubSettings } from './ai-settings';
import { GlobalShortcutField } from './global-shortcut-field';

// Inkdrop's Preferences sidebar order, with Plugins › Install nested.
const sections: readonly {
  id: string;
  label: string;
  icon: typeof Settings2;
  nested?: boolean;
}[] = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'editing', label: 'Edición', icon: Type },
  { id: 'preview', label: 'Vista previa', icon: Eye },
  { id: 'themes', label: 'Temas', icon: Palette },
  { id: 'keybindings', label: 'Atajos', icon: Keyboard },
  { id: 'backup', label: 'Respaldo', icon: Archive },
  { id: 'activity', label: 'Actividad', icon: Activity },
  { id: 'sync', label: 'Sincronización', icon: RefreshCw },
  { id: 'plugins', label: 'Plugins', icon: Puzzle },
  { id: 'plugin-install', label: 'Instalar', icon: Download, nested: true },
  { id: 'integrations', label: 'Integraciones', icon: Plug },
];
const accentLabels: Record<Preferences['accentColor'], string> = {
  theme: 'Color del tema',
  blue: 'Azul',
  violet: 'Violeta',
  pink: 'Rosa',
  red: 'Rojo',
  orange: 'Naranja',
  green: 'Verde',
  teal: 'Turquesa',
};
type Section = string;
// The help box Inkdrop shows at the top of some sections.
const intros: Partial<Record<Section, string>> = {
  themes:
    'Los temas cambian el aspecto de la interfaz, del editor y de la vista previa. Funcionan los temas de Inkdrop 6.',
  keybindings:
    'Mod equivale a Command en macOS y Ctrl en Windows/Linux. Las secuencias se separan con espacios. Un campo vacío desactiva el atajo.',
  integrations:
    'Conecta asistentes de IA y otras apps con tus notas. Tú eliges qué pueden ver.',
};

export function SettingsDialog() {
  const preferences = useWorkspace((state) => state.preferences);
  const update = useWorkspace((state) => state.updatePreferences);
  const setOpen = useWorkspace((state) => state.setSettingsOpen);
  const error = useWorkspace((state) => state.preferencesError);
  const books = useWorkspace((state) => state.library.notebooks);
  const refresh = useWorkspace((state) => state.refreshNotes);
  const [section, setSection] = useState<Section>(
    useWorkspace((state) => state.settingsSection),
  );
  const [query, setQuery] = useState('');
  const nav = useRef<HTMLDivElement>(null);
  const choose = (value: Section) => {
    setSection(value);
    setQuery('');
  };
  const tabsKeyDown = (event: KeyboardEvent) => {
    const index = sections.findIndex((value) => value.id === section);
    const next =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? (index + 1) % sections.length
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? (index + sections.length - 1) % sections.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? sections.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    choose(sections[next].id);
    nav.current
      ?.querySelectorAll<HTMLButtonElement>('[role=tab]')
      [next]?.focus();
  };
  const toggle = (
    key: keyof Preferences,
    label: string,
    description?: string,
  ) => (
    <label className="settings-toggle">
      <input
        type="checkbox"
        aria-label={label}
        checked={!!preferences[key]}
        onChange={(event) => void update({ [key]: event.target.checked })}
      />
      <span>
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
    </label>
  );
  const range = (
    key:
      | 'sidebarWidth'
      | 'noteListWidth'
      | 'editorFontSize'
      | 'previewFontSize'
      | 'splitRatio'
      | 'readableWidth',
    label: string,
    min: number,
    max: number,
    unit = 'px',
  ) => (
    <label>
      {label}
      <CommitRange
        label={label}
        min={min}
        max={max}
        unit={unit}
        value={preferences[key]}
        onCommit={(value) => void update({ [key]: value })}
      />
    </label>
  );
  return (
    <Modal
      title="Preferencias"
      className="preferences-dialog"
      onClose={() => setOpen(false)}
    >
      <div className="preferences-body">
        <div
          className="preferences-navigation"
          role="tablist"
          aria-label="Secciones de Preferencias"
          aria-orientation="vertical"
          ref={nav}
          onKeyDown={tabsKeyDown}
        >
          {sections.map(({ id, label, icon: Icon, nested }) => (
            <button
              key={id}
              type="button"
              role="tab"
              data-level={nested ? '2' : '1'}
              id={`settings-tab-${id}`}
              aria-selected={section === id}
              aria-controls={`settings-panel-${id}`}
              tabIndex={section === id ? 0 : -1}
              onClick={() => choose(id)}
            >
              <span>{label}</span>
              <Icon size={17} aria-hidden="true" />
            </button>
          ))}
        </div>
        <section
          className="preferences-panel"
          role="tabpanel"
          id={`settings-panel-${section}`}
          aria-labelledby={`settings-tab-${section}`}
          tabIndex={0}
        >
          <div className="settings-content">
            <header className="settings-section-header">
              <h3>
                {section === 'plugin-install'
                  ? 'Plugins › Instalar'
                  : sections.find((value) => value.id === section)!.label}
              </h3>
              <span className="settings-saved">
                <Check size={13} />
                {error ? 'Error al guardar' : 'Guardado automático'}
              </span>
            </header>
            {intros[section] && (
              <p className="preferences-intro" role="note">
                {intros[section]}
              </p>
            )}
            {section === 'general' && (
              <>
                <SettingGroup title="Notas">
                  <label>
                    Notebook predeterminado
                    <select
                      value={preferences.defaultNotebookId ?? ''}
                      onChange={(event) =>
                        void update({
                          defaultNotebookId: event.target.value || null,
                        })
                      }
                    >
                      <option value="">Inbox</option>
                      {books.map((book) => (
                        <option key={book.id} value={book.id}>
                          {book.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="settings-description">
                    Las notas nuevas en Todas las notas se crean aquí. Dentro de
                    un contexto se usa su notebook.
                  </p>
                  <label>
                    Historial de versiones
                    <select
                      value={preferences.revisionHistory}
                      onChange={(event) =>
                        void update({
                          revisionHistory: event.target
                            .value as Preferences['revisionHistory'],
                        })
                      }
                    >
                      <option value="balanced">
                        Equilibrado: todo 24 horas, luego por hora y por día
                      </option>
                      <option value="extended">
                        Amplio: todo 30 días, luego una versión por día
                      </option>
                      <option value="all">Completo: no borrar nada</option>
                    </select>
                  </label>
                  <p className="settings-description">
                    Cada autoguardado añade una versión. «Completo» puede ocupar
                    mucho espacio. Al reducir el historial, las versiones que
                    sobran se borran de forma definitiva al día siguiente o al
                    volver a abrir InkNote.
                  </p>
                  <label>
                    Orden de las notas
                    <select
                      value={preferences.noteSort}
                      onChange={(event) => {
                        void update({
                          noteSort: event.target
                            .value as Preferences['noteSort'],
                        });
                        void refresh();
                      }}
                    >
                      <option value="updated-desc">
                        Última modificación, recientes primero
                      </option>
                      <option value="updated-asc">
                        Última modificación, antiguas primero
                      </option>
                      <option value="created-desc">
                        Fecha de creación, recientes primero
                      </option>
                      <option value="created-asc">
                        Fecha de creación, antiguas primero
                      </option>
                      <option value="title-asc">Título, de la A a la Z</option>
                      <option value="title-desc">Título, de la Z a la A</option>
                    </select>
                  </label>
                  {toggle(
                    'showNoteCounts',
                    'Mostrar cantidad de notas',
                    'Totales de la biblioteca, notebooks, estados y etiquetas.',
                  )}
                </SettingGroup>
                <SettingGroup title="Interfaz">
                  <div
                    className="accent-options"
                    role="radiogroup"
                    aria-label="Color de acento"
                  >
                    <span>Color de acento</span>
                    {accentColorSchema.options.map((color) => (
                      <button
                        key={color}
                        type="button"
                        role="radio"
                        aria-checked={preferences.accentColor === color}
                        aria-label={accentLabels[color]}
                        title={accentLabels[color]}
                        style={
                          color === 'theme'
                            ? undefined
                            : { background: accentColors[color] }
                        }
                        onClick={() => void update({ accentColor: color })}
                      >
                        {color === 'theme' && <Palette size={14} />}
                      </button>
                    ))}
                  </div>
                  <label>
                    Densidad de la lista de notas
                    <select
                      value={preferences.noteListDensity}
                      onChange={(event) =>
                        void update({
                          noteListDensity: event.target
                            .value as Preferences['noteListDensity'],
                        })
                      }
                    >
                      <option value="comfortable">Cómoda</option>
                      <option value="compact">
                        Compacta, con más notas a la vista
                      </option>
                    </select>
                  </label>
                  <label>
                    Etiquetas en la barra lateral
                    <select
                      value={preferences.sidebarTagLimit}
                      onChange={(event) =>
                        void update({
                          sidebarTagLimit: Number(event.target.value),
                        })
                      }
                    >
                      {[5, 8, 12, 20].map((limit) => (
                        <option key={limit} value={limit}>
                          Las {limit} más usadas y «Ver todas»
                        </option>
                      ))}
                      <option value={0}>Todas</option>
                    </select>
                  </label>
                  {toggle(
                    'showShareButton',
                    'Mostrar el botón Compartir',
                    'Sin él, sus opciones están en el menú de tres puntos de la nota.',
                  )}
                  {toggle(
                    'blurDialogBackdrop',
                    'Desenfocar el fondo de las ventanas',
                  )}
                  {toggle(
                    'reopenLastNote',
                    'Volver a la última nota al abrir',
                    'Recupera la nota, el notebook y la línea en la que estabas.',
                  )}
                  {toggle(
                    'showStatusBar',
                    'Mostrar la barra de estado',
                    'Caracteres, palabras, tiempo de lectura y estado del guardado.',
                  )}
                  {toggle('reduceMotion', 'Reducir animaciones')}
                </SettingGroup>
                <SettingGroup title="Escritorio">
                  {toggle(
                    'trayEnabled',
                    'Mostrar icono en la bandeja del sistema',
                    'InkNote sigue abierto al cerrar la ventana y ofrece una nota rápida desde el icono.',
                  )}
                  <GlobalShortcutField
                    label="Atajo global para mostrar u ocultar InkNote"
                    value={preferences.globalToggleShortcut}
                    onChange={(value) =>
                      void update({ globalToggleShortcut: value })
                    }
                  />
                  <GlobalShortcutField
                    label="Atajo global para crear una nota rápida"
                    value={preferences.globalQuickNoteShortcut}
                    onChange={(value) =>
                      void update({ globalQuickNoteShortcut: value })
                    }
                  />
                </SettingGroup>
                <SettingGroup title="Actualizaciones">
                  {toggle(
                    'checkForUpdates',
                    'Buscar actualizaciones automáticamente',
                    'Al iniciar y una vez al día, InkNote pregunta a GitHub cuál es la última versión. No envía tus notas ni tus datos.',
                  )}
                </SettingGroup>
                <SettingGroup title="Paneles">
                  {toggle(
                    'developmentMode',
                    'Modo de desarrollo',
                    'Permite inspeccionar elementos desde el menú contextual. Requiere reiniciar la aplicación.',
                  )}
                  {range('sidebarWidth', 'Anchura de biblioteca', 160, 400)}
                  {range('noteListWidth', 'Anchura de lista', 220, 480)}
                  <label>
                    Vista del editor
                    <select
                      value={preferences.editorMode}
                      onChange={(event) =>
                        void update({
                          editorMode: event.target.value as EditorMode,
                        })
                      }
                    >
                      <option value="edit">Sólo editor</option>
                      <option value="split">Editor y vista previa</option>
                      <option value="preview">Sólo vista previa</option>
                    </select>
                  </label>
                  {range(
                    'splitRatio',
                    'Reparto editor y vista previa',
                    20,
                    80,
                    '%',
                  )}
                </SettingGroup>
              </>
            )}
            {section === 'editing' && (
              <>
                <SettingGroup title="Tipografía">
                  <FontField
                    label="Fuente del editor"
                    setting="editorFontFamily"
                    placeholder="Predeterminada del tema / monoespaciada del sistema"
                  />
                  {range('editorFontSize', 'Tamaño del editor', 10, 40)}
                  <LineHeight
                    setting="editorLineHeight"
                    label="Interlineado del editor"
                  />
                </SettingGroup>
                <SettingGroup title="Comportamiento">
                  {toggle('lineNumbers', 'Mostrar números de línea')}
                  <label>
                    Posición del selector de modo
                    <select
                      aria-label="Posición del selector de modo"
                      value={preferences.editorModeSwitchPlacement}
                      onChange={(event) =>
                        void update({
                          editorModeSwitchPlacement: event.target.value as
                            | 'top'
                            | 'side',
                        })
                      }
                    >
                      <option value="top">Arriba, en la barra superior</option>
                      <option value="side">
                        Lateral, en el borde derecho del panel visible
                      </option>
                    </select>
                  </label>
                  <label>
                    Modo de teclado
                    <select
                      value={preferences.keyboardMode}
                      onChange={(event) =>
                        void update({
                          keyboardMode:
                            event.target.value === 'vim' ? 'vim' : 'standard',
                        })
                      }
                    >
                      <option value="standard">Estándar</option>
                      <option value="vim">Vim</option>
                    </select>
                  </label>
                  <label>
                    Ajuste de líneas (word wrap)
                    <select
                      aria-label="Ajuste de líneas (word wrap)"
                      value={preferences.lineWrapping}
                      onChange={(event) =>
                        void update({
                          lineWrapping: event.target
                            .value as Preferences['lineWrapping'],
                        })
                      }
                    >
                      <option value="off">Desactivado</option>
                      <option value="all">Todas las líneas</option>
                      <option value="prose">Sólo prosa</option>
                      <option value="cursor">
                        Sin ajuste en el bloque del cursor
                      </option>
                    </select>
                  </label>
                  <p className="settings-description">
                    El ajuste es visual: no añade saltos de línea al Markdown.
                    «Todas las líneas» también parte el código y las tablas. Con
                    «Sin ajuste en el bloque del cursor» solo se desplaza en
                    horizontal el bloque de código o la tabla que editas.
                  </p>
                  {preferences.lineWrapping !== 'off' &&
                    toggle(
                      'wrapTables',
                      'Partir también las tablas',
                      'Sin esta opción, las filas de las tablas nunca se parten y una tabla ancha se desplaza en horizontal.',
                    )}
                  <label>
                    Buscador de la nota
                    <select
                      value={preferences.findBarPlacement}
                      onChange={(event) =>
                        void update({
                          findBarPlacement:
                            event.target.value === 'fixed'
                              ? 'fixed'
                              : 'floating',
                        })
                      }
                    >
                      <option value="floating">Flotante sobre el texto</option>
                      <option value="fixed">
                        Fijo arriba, sin tapar el texto
                      </option>
                    </select>
                  </label>
                  {toggle('activeLine', 'Resaltar línea activa')}
                  {toggle('readableLineLength', 'Limitar anchura de lectura')}
                  {preferences.readableLineLength &&
                    range('readableWidth', 'Anchura de lectura', 500, 1600)}
                  {toggle(
                    'dimInactiveLines',
                    'Modo enfoque',
                    'Atenúa las líneas que no estás escribiendo.',
                  )}
                  {toggle('steadyCaret', 'Cursor sin parpadeo')}
                  {toggle('spellcheck', 'Revisión ortográfica del sistema')}
                  {toggle(
                    'linkTitleFetch',
                    'Buscar el título de los enlaces pegados',
                    'InkNote consultará cada página al pegar su URL, y ese sitio verá tu dirección IP. Sin esta opción, sólo se consulta si lo pides en cada enlace.',
                  )}
                  {toggle(
                    'showToolbar',
                    'Mostrar la barra sobre el editor',
                    'Sin ella, el formato aparece flotando al seleccionar texto y los tamaños de imagen, al poner el cursor en una imagen.',
                  )}
                  <label>
                    Posición de la barra de formato
                    <select
                      value={preferences.toolbarPlacement}
                      disabled={!preferences.showToolbar}
                      onChange={(event) =>
                        void update({
                          toolbarPlacement:
                            event.target.value === 'fixed'
                              ? 'fixed'
                              : 'floating',
                        })
                      }
                    >
                      <option value="floating">
                        Flotante sobre la selección
                      </option>
                      <option value="fixed">Fija sobre el editor</option>
                    </select>
                  </label>
                </SettingGroup>
              </>
            )}
            {section === 'preview' && (
              <>
                <SettingGroup title="Imágenes externas">
                  <label>
                    Imágenes de Internet
                    <select
                      value={preferences.remoteImages}
                      onChange={(event) =>
                        void update({
                          remoteImages: event.target.value as
                            | 'blocked'
                            | 'allowed',
                        })
                      }
                    >
                      <option value="blocked">
                        Bloqueadas, salvo en las notas que permitas
                      </option>
                      <option value="allowed">Mostrar siempre</option>
                    </select>
                  </label>
                  <p className="settings-description">
                    Al cargar una imagen externa, su sitio puede ver tu
                    dirección IP y saber cuándo abres la nota. Solo se cargan
                    imágenes por HTTPS.
                  </p>
                  {preferences.remoteImageNotes.length > 0 && (
                    <button
                      className="button"
                      type="button"
                      onClick={() => void update({ remoteImageNotes: [] })}
                    >
                      Olvidar los permisos de{' '}
                      {preferences.remoteImageNotes.length}{' '}
                      {preferences.remoteImageNotes.length === 1
                        ? 'nota'
                        : 'notas'}
                    </button>
                  )}
                </SettingGroup>
                <SettingGroup title="Tipografía">
                  <FontField
                    label="Fuente de la vista previa"
                    setting="previewFontFamily"
                    placeholder="Predeterminada del tema / interfaz del sistema"
                  />
                  {range(
                    'previewFontSize',
                    'Tamaño de la vista previa',
                    10,
                    40,
                  )}
                  <LineHeight
                    setting="previewLineHeight"
                    label="Interlineado de la vista previa"
                  />
                  {toggle(
                    'syncScroll',
                    'Sincronizar desplazamiento',
                    'Editor y vista previa siguen la misma posición del documento.',
                  )}
                </SettingGroup>
                <SettingGroup title="Math" icon={<Calculator size={17} />}>
                  {toggle(
                    'mathEnabled',
                    'Renderizar fórmulas matemáticas',
                    'KaTeX: fórmulas en línea, bloques y código math.',
                  )}
                </SettingGroup>
                <SettingGroup title="Mermaid" icon={<Workflow size={17} />}>
                  {toggle(
                    'codeLineNumbers',
                    'Numerar siempre los bloques de código',
                    'También se aplica al exportar a HTML y PDF.',
                  )}
                  {toggle('mermaidEnabled', 'Renderizar diagramas Mermaid')}
                  {toggle(
                    'mermaidPanZoom',
                    'Pan y zoom',
                    'Pellizca el touchpad o usa Ctrl/Cmd + desplazamiento para ampliar. Arrastra para mover.',
                  )}
                  {toggle(
                    'mermaidToolbar',
                    'Mostrar controles del diagrama',
                    'Ampliar, reducir, restablecer y abrir en pantalla completa.',
                  )}
                </SettingGroup>
              </>
            )}
            {section === 'themes' && <ThemeSettings />}
            {section === 'backup' && <BackupSettings />}
            {section === 'activity' && <ActivitySettings />}
            {section === 'sync' && <SyncSettings />}
            {section === 'plugins' && <PluginSettings />}
            {section === 'plugin-install' && <PluginSettings view="install" />}
            {section === 'integrations' && (
              <>
                <IntegrationSettings />
                <AiSettings />
                <GithubSettings />
              </>
            )}
            {section === 'keybindings' && (
              <>
                <label className="settings-search">
                  <Search size={16} />
                  <input
                    type="search"
                    aria-label="Buscar atajos"
                    placeholder="Buscar comando o atajo"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <KeymapFileStatus />
                <Keybindings query={query} />
                <button
                  className="button"
                  type="button"
                  onClick={() => void update({ keybindings: [] })}
                >
                  Restablecer atajos personalizados
                </button>
              </>
            )}
            {error && (
              <p role="alert">
                No se pudo guardar la configuración. Los valores anteriores
                siguen disponibles.
              </p>
            )}
          </div>
        </section>
      </div>
    </Modal>
  );
}
