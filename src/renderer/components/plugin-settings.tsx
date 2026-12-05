import { useCallback, useEffect, useState } from 'react';
import type { PluginInfo, RegistryPlugin } from '../../shared/plugins';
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
          installed={plugins.map((item) => item.name)}
          onInstalled={(name) => {
            refresh();
            toggle(name, true);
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

// Inkdrop's plugin catalog. Installing downloads the package and its npm
// dependencies (no install scripts), then turns the plugin on.
function PluginCatalog({
  installed,
  onInstalled,
}: {
  installed: readonly string[];
  onInstalled: (name: string) => void;
}) {
  const api = useWorkspace((state) => state.pluginApi);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<RegistryPlugin[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      void api.plugins.browse({ query }).then((result) => {
        if (!active) return;
        setResults(result.ok ? result.data : []);
        setFailed(!result.ok);
        setLoading(false);
      });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, query]);
  const install = (name: string) => {
    setBusy(name);
    setError(null);
    void api.plugins.installFromCatalog(name).then((result) => {
      setBusy(null);
      if (!result.ok) setError('No se pudo descargar el plugin.');
      else if (!result.data.ok) setError(result.data.message);
      else onInstalled(result.data.name);
    });
  };
  return (
    <SettingGroup title="Catálogo de Inkdrop">
      <input
        type="search"
        aria-label="Buscar plugins"
        placeholder="Buscar plugins"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {loading && <p role="status">Consultando catálogo…</p>}
      {failed && (
        <p role="alert">No se pudo consultar el catálogo de Inkdrop.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <ul className="preferences-cards">
        {results.map((plugin) => {
          const present = installed.includes(plugin.name);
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
                    {`v${plugin.version}`}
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
                  aria-label={`Instalar ${plugin.name}`}
                  disabled={present || !!busy}
                  onClick={() => install(plugin.name)}
                >
                  {present
                    ? 'Instalado'
                    : busy === plugin.name
                      ? 'Instalando…'
                      : 'Instalar'}
                </button>
              </footer>
            </li>
          );
        })}
      </ul>
    </SettingGroup>
  );
}
