import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isNewerVersion,
  type PluginInfo,
  type RegistryPlugin,
} from '../../shared/plugins';
import { useWorkspace } from '../state/workspace-context';
import { Puzzle, Search, Trash2 } from 'lucide-react';
import { SettingGroup } from './settings-controls';

export function PluginSettings({
  view = 'installed',
}: {
  /** Inkdrop's Plugins page, or its Plugins › Install page. */
  view?: 'installed' | 'install';
}) {
  const preferences = useWorkspace((state) => state.preferences);
  const update = useWorkspace((state) => state.updatePreferences);
  const api = useWorkspace((state) => state.pluginApi);
  const statuses = useWorkspace((state) => state.pluginStatuses);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const refresh = useCallback(() => {
    void api.plugins.list().then((result) => {
      if (result.ok) setPlugins(result.data);
    });
  }, [api]);
  useEffect(refresh, [refresh]);
  const toggle = (name: string, on: boolean) =>
    void update({
      enabledPlugins: on
        ? [...new Set([...preferences.enabledPlugins, name])]
        : preferences.enabledPlugins.filter((item) => item !== name),
    });
  if (view === 'install')
    return (
      <>
        <p className="preferences-intro" role="note">
          Busca en el catálogo de Inkdrop: solo aparecen los plugins que
          funcionan en InkNote. Al instalar uno se descargan también sus
          paquetes de npm, sin ejecutar scripts, y queda activado.
        </p>
        {message && <p role="alert">{message}</p>}
        <PluginCatalog
          installed={plugins}
          onInstalled={(name) => {
            // An update keeps the plugin on or off, as it was.
            if (!plugins.some((item) => item.name === name)) toggle(name, true);
            refresh();
          }}
        />
        <SettingGroup title="Plugin local">
          <p className="settings-description">
            Instala un plugin que tengas en una carpeta, por ejemplo uno que
            estés desarrollando.
          </p>
          <div className="settings-inline-actions">
            <button
              className="button"
              type="button"
              onClick={() => {
                setMessage(null);
                void api.plugins.install().then((result) => {
                  if (!result.ok) setMessage('No se pudo instalar el plugin.');
                  else if (result.data && !result.data.ok)
                    setMessage(result.data.message);
                  refresh();
                });
              }}
            >
              Instalar desde una carpeta
            </button>
          </div>
        </SettingGroup>
      </>
    );
  const query = filter.trim().toLowerCase();
  const shown = plugins.filter(
    ({ name, description }) =>
      !query ||
      name.toLowerCase().includes(query) ||
      description.toLowerCase().includes(query),
  );
  return (
    <>
      <p className="preferences-intro" role="note">
        Los plugins añaden funciones nuevas o cambian el aspecto de InkNote, y
        puedes activarlos o desactivarlos cuando quieras. Como en Inkdrop, se
        ejecutan en la ventana con acceso completo a tus archivos y a la red, y
        pueden leer y modificar tus notas: instala solo plugins en los que
        confíes. Activar el primero, o desactivar el último, pide reiniciar
        InkNote.
      </p>
      <header className="preferences-list-header">
        <h4>
          <Puzzle size={17} aria-hidden="true" />
          Plugins instalados
        </h4>
        <label className="settings-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Filtrar plugins"
            placeholder="Filtrar…"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </label>
      </header>
      <div className="preferences-cards">
        {shown.map(({ name, version, description }) => {
          const on = preferences.enabledPlugins.includes(name);
          return (
            <article className="preferences-card" key={name} aria-label={name}>
              <div className="preferences-card-body">
                <header>
                  <strong>{name}</strong>
                  <span className="preferences-card-version">
                    <Puzzle size={13} aria-hidden="true" />
                    {`v${version}`}
                  </span>
                </header>
                {description && <p>{description}</p>}
                {on && statuses[name] && <p role="alert">{statuses[name]}</p>}
              </div>
              <footer className="preferences-card-actions">
                <button
                  className="ui icon button preferences-card-delete"
                  type="button"
                  aria-label={`Eliminar ${name}`}
                  title="Eliminar"
                  onClick={() => {
                    toggle(name, false);
                    void api.plugins.remove(name).then(refresh);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
                <input
                  type="checkbox"
                  role="switch"
                  className="preferences-switch"
                  aria-label={`Activar ${name}`}
                  checked={on}
                  onChange={(event) => toggle(name, event.target.checked)}
                />
              </footer>
            </article>
          );
        })}
      </div>
      {!plugins.length && (
        <p className="settings-description">
          No hay plugins instalados. Busca uno en Plugins › Instalar.
        </p>
      )}
      {plugins.length > 0 && !shown.length && (
        <p className="settings-description">
          Ningún plugin coincide con «{filter}».
        </p>
      )}
      <SettingGroup title="Script de inicio">
        <label className="settings-toggle">
          <input
            type="checkbox"
            checked={preferences.initScriptEnabled}
            onChange={(event) =>
              void update({ initScriptEnabled: event.target.checked })
            }
          />
          Ejecutar init.js al iniciar InkNote
        </label>
        <p className="settings-description">
          Se ejecuta con las mismas limitaciones que un plugin.
        </p>
        {preferences.initScriptEnabled && statuses.init && (
          <p role="alert">{statuses.init}</p>
        )}
        <div className="settings-inline-actions">
          <button
            className="button"
            type="button"
            onClick={() => void api.plugins.openInit()}
          >
            Abrir init.js
          </button>
        </div>
      </SettingGroup>
    </>
  );
}

const pluginsPerPage = 8;
type CatalogOrder = 'downloads' | 'name';

// Inkdrop's plugin catalog. Installing downloads the package and its npm
// dependencies (no install scripts), then turns the plugin on.
function PluginCatalog({
  installed,
  onInstalled,
}: {
  installed: readonly PluginInfo[];
  onInstalled: (name: string) => void;
}) {
  const api = useWorkspace((state) => state.pluginApi);
  const reloadWindow = useWorkspace((state) => state.reloadWindow);
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<CatalogOrder>('downloads');
  const [page, setPage] = useState(0);
  const [results, setResults] = useState<RegistryPlugin[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    void api.plugins.browse({ query }).then((result) => {
      if (!active) return;
      setResults(result.ok ? result.data : []);
      setFailed(!result.ok);
      setLoading(false);
      setPage(0);
    });
    return () => {
      active = false;
    };
  }, [api, query, attempt]);
  const install = (name: string, update: boolean) => {
    setBusy(name);
    setError(null);
    setUpdated(null);
    void api.plugins.installFromCatalog(name).then((result) => {
      setBusy(null);
      if (!result.ok) setError('No se pudo descargar el plugin.');
      else if (!result.data.ok) setError(result.data.message);
      else {
        onInstalled(result.data.name);
        if (update) setUpdated(name);
      }
    });
  };
  const sorted =
    order === 'name'
      ? results.toSorted((a, b) => a.name.localeCompare(b.name))
      : results;
  const pages = Math.max(1, Math.ceil(sorted.length / pluginsPerPage));
  const start = page * pluginsPerPage;
  const visible = sorted.slice(start, start + pluginsPerPage);
  const open = (next: number) => {
    setPage(next);
    list.current?.scrollIntoView?.({ block: 'nearest' });
  };
  return (
    <SettingGroup title="Catálogo de Inkdrop">
      <div className="catalog-controls">
        <label className="settings-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar plugins"
            placeholder="Buscar plugins"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="Ordenar plugins"
          value={order}
          onChange={(event) => {
            setOrder(event.target.value === 'name' ? 'name' : 'downloads');
            setPage(0);
          }}
        >
          <option value="downloads">Más descargados</option>
          <option value="name">Nombre</option>
        </select>
      </div>
      {loading && !results.length && <p role="status">Consultando catálogo…</p>}
      {failed && (
        <div className="settings-inline-actions">
          <p role="alert">No se pudo consultar el catálogo de Inkdrop.</p>
          <button
            type="button"
            className="button"
            onClick={() => setAttempt(attempt + 1)}
          >
            Reintentar
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {updated && (
        <div className="settings-inline-actions" role="status">
          <span>
            {updated} está actualizado. Recarga la ventana para usarlo.
          </span>
          <button
            type="button"
            className="button"
            onClick={() => void reloadWindow()}
          >
            Recargar
          </button>
        </div>
      )}
      {!loading && !failed && !results.length && (
        <p className="settings-description">
          Ningún plugin compatible coincide con «{query}».
        </p>
      )}
      <ul className="preferences-cards" ref={list}>
        {visible.map((plugin) => {
          const current = installed.find((item) => item.name === plugin.name);
          const update =
            !!current && isNewerVersion(plugin.version, current.version);
          return (
            <li
              key={plugin.name}
              aria-label={plugin.name}
              className="preferences-card"
            >
              <div className="preferences-card-body">
                <header>
                  <strong>{plugin.name}</strong>
                  <span className="preferences-card-version">
                    <Puzzle size={13} aria-hidden="true" />
                    {update
                      ? `v${current.version} → v${plugin.version}`
                      : `v${plugin.version}`}
                  </span>
                </header>
                <p>{plugin.description}</p>
              </div>
              <footer className="preferences-card-actions">
                <small>
                  {plugin.downloads.toLocaleString()} descargas
                  {plugin.dependencies > 0 &&
                    ` · instala ${plugin.dependencies} ${
                      plugin.dependencies === 1 ? 'paquete' : 'paquetes'
                    } de npm`}
                </small>
                <button
                  type="button"
                  className="ui button"
                  aria-label={`${update ? 'Actualizar' : 'Instalar'} ${plugin.name}`}
                  disabled={(!!current && !update) || !!busy}
                  onClick={() => install(plugin.name, update)}
                >
                  {busy === plugin.name
                    ? 'Instalando…'
                    : update
                      ? 'Actualizar'
                      : current
                        ? 'Instalado'
                        : 'Instalar'}
                </button>
              </footer>
            </li>
          );
        })}
      </ul>
      {sorted.length > 0 && (
        <nav className="catalog-pages" aria-label="Páginas del catálogo">
          <button
            type="button"
            className="button"
            disabled={page === 0}
            onClick={() => open(page - 1)}
          >
            Anterior
          </button>
          <span role="status">
            {start + 1}–{start + visible.length} de {sorted.length} plugins
          </span>
          <button
            type="button"
            className="button"
            disabled={page >= pages - 1}
            onClick={() => open(page + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
    </SettingGroup>
  );
}
