import { useCallback, useEffect, useState } from 'react';
import type { PluginInfo, RegistryPlugin } from '../../shared/plugins';
import { useWorkspace } from '../state/workspace-context';
import { SettingGroup } from './settings-controls';

export function PluginSettings() {
  const preferences = useWorkspace((state) => state.preferences);
  const update = useWorkspace((state) => state.updatePreferences);
  const api = useWorkspace((state) => state.pluginApi);
  const statuses = useWorkspace((state) => state.pluginStatuses);
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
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
  return (
    <>
      <SettingGroup title="Plugins">
        <p className="settings-description">
          Como en Inkdrop, los plugins se ejecutan en la ventana con acceso
          completo a tus archivos y a la red, y pueden leer y modificar tus
          notas. Instala solo plugins en los que confíes. Activar el primero, o
          desactivar el último, pide reiniciar InkNote.
        </p>
        {plugins.map(({ name, version, description }) => {
          const on = preferences.enabledPlugins.includes(name);
          return (
            <div className="plugin-row" key={name}>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  aria-label={`Activar ${name}`}
                  checked={on}
                  onChange={(event) => toggle(name, event.target.checked)}
                />
                <span>
                  {name} <small>{version}</small>
                </span>
              </label>
              {description && (
                <p className="settings-description">{description}</p>
              )}
              {on && statuses[name] && <p role="alert">{statuses[name]}</p>}
              <button
                className="button"
                type="button"
                onClick={() => {
                  toggle(name, false);
                  void api.plugins.remove(name).then(refresh);
                }}
              >
                Eliminar
              </button>
            </div>
          );
        })}
        {!plugins.length && (
          <p className="settings-description">No hay plugins instalados.</p>
        )}
        {message && <p role="alert">{message}</p>}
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
          <button
            className="button"
            type="button"
            aria-expanded={catalogOpen}
            onClick={() => setCatalogOpen(!catalogOpen)}
          >
            Explorar catálogo
          </button>
        </div>
      </SettingGroup>
      {catalogOpen && (
        <PluginCatalog
          installed={plugins.map((item) => item.name)}
          onInstalled={(name) => {
            refresh();
            toggle(name, true);
          }}
        />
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
      <ul className="theme-registry-results">
        {results.map((plugin) => {
          const present = installed.includes(plugin.name);
          return (
            <li key={plugin.name} aria-label={plugin.name}>
              <div>
                <strong>{plugin.name}</strong>
                <p>{plugin.description}</p>
                <small>
                  {plugin.version} · {plugin.downloads.toLocaleString()}{' '}
                  descargas
                  {plugin.dependencies > 0 &&
                    ` · instala ${plugin.dependencies} ${
                      plugin.dependencies === 1 ? 'paquete' : 'paquetes'
                    } de npm`}
                </small>
              </div>
              <button
                type="button"
                className="button"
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
            </li>
          );
        })}
      </ul>
    </SettingGroup>
  );
}
