import { useEffect, useState } from 'react';
import {
  defaultAiModels,
  type AiProvider,
  type AiStatus,
  type CompatibleProvider,
} from '../../shared/ai';
import { useWorkspace } from '../state/workspace-context';
import type { Preferences } from '../../shared/preferences';
import { SettingGroup } from './settings-controls';
import { copyText } from '../editor/clipboard';

const builtIn: readonly (readonly [AiProvider, string])[] = [
  ['anthropic', 'Anthropic (Claude)'],
  ['openai', 'OpenAI'],
  ['ollama', 'Ollama (en este equipo)'],
];

const slug = (name: string) =>
  name
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 40) || 'proveedor';

function ProviderKey({ provider }: { provider: string }) {
  const getStatus = useWorkspace((state) => state.getAiStatus);
  const saveKey = useWorkspace((state) => state.setAiKey);
  const clearKey = useWorkspace((state) => state.clearAiKey);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [key, setKey] = useState('');
  const [saveError, setSaveError] = useState(false);
  const save = () => {
    const value = key.trim();
    if (!value) return;
    setSaveError(false);
    void saveKey(provider, value)
      .catch(() => null)
      .then((result) => {
        // On failure the key stays in the field so it isn't lost silently.
        if (!result?.ok) return setSaveError(true);
        setStatus(result.data);
        setKey('');
      });
  };
  useEffect(() => {
    let active = true;
    setStatus(null);
    void getStatus(provider).then((result) => {
      if (active && result.ok) setStatus(result.data);
    });
    return () => {
      active = false;
    };
  }, [getStatus, provider]);
  const variable =
    provider === 'anthropic'
      ? 'ANTHROPIC_API_KEY'
      : provider === 'openai'
        ? 'OPENAI_API_KEY'
        : `${provider
            .replace(/^compatible:/, '')
            .toUpperCase()
            .replaceAll(/[^A-Z0-9]/g, '_')}_API_KEY`;
  return (
    <>
      <label>
        Clave de API
        <input
          type="password"
          autoComplete="off"
          placeholder={status?.hasKey ? 'Clave guardada' : ''}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            save();
          }}
        />
      </label>
      {saveError && (
        <p className="settings-error" role="alert">
          No se pudo guardar la clave. Inténtalo de nuevo.
        </p>
      )}
      <p className="settings-description">
        {status?.fromEnvironment
          ? `Se usa la variable de entorno ${variable}. Una clave guardada aquí tiene prioridad.`
          : `La clave se guarda en el llavero del sistema. También puedes usar la variable ${variable}.`}
      </p>
      {status && !status.persisted && (
        <p className="settings-description">
          Este sistema no tiene un llavero disponible. La clave se olvida al
          cerrar InkNote.
        </p>
      )}
      <div className="settings-inline-actions">
        <button
          className="button"
          type="button"
          disabled={!key.trim()}
          onClick={save}
        >
          Guardar clave
        </button>
        {status?.hasKey && !status.fromEnvironment && (
          <button
            className="button"
            type="button"
            onClick={() => {
              void clearKey(provider).then((result) => {
                if (result.ok) setStatus(result.data);
              });
            }}
          >
            Eliminar clave
          </button>
        )}
      </div>
    </>
  );
}

function CompatibleProviderForm({
  existing,
  onAdd,
  onCancel,
}: {
  existing: readonly CompatibleProvider[];
  onAdd: (provider: CompatibleProvider) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  let id = slug(name);
  for (let n = 2; existing.some((item) => item.id === id); n++)
    id = `${slug(name).slice(0, 36)}-${n}`;
  return (
    <fieldset className="ai-provider-form">
      <legend>Proveedor compatible con OpenAI</legend>
      <label>
        Nombre
        <input
          type="text"
          placeholder="Groq, LM Studio, OpenRouter…"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label>
        Dirección (base URL)
        <input
          type="url"
          placeholder="http://localhost:11434/v1"
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
        />
      </label>
      <label>
        Modelo del proveedor
        <input
          type="text"
          value={model}
          onChange={(event) => setModel(event.target.value)}
        />
      </label>
      <div className="settings-inline-actions">
        <button
          className="button button--primary"
          type="button"
          disabled={!name.trim() || !baseUrl.trim()}
          onClick={() =>
            onAdd({
              id,
              name: name.trim(),
              baseUrl: baseUrl.trim(),
              model: model.trim(),
            })
          }
        >
          Añadir proveedor
        </button>
        <button className="button" type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </fieldset>
  );
}

// Inkdrop v6 "AI Integrations": bring your own key, Auto uses the first
// configured provider, and any number of OpenAI-compatible providers.
export function AiSettings() {
  const preferences = useWorkspace((state) => state.preferences);
  const update = useWorkspace((state) => state.updatePreferences);
  const [model, setModel] = useState(preferences.aiModel);
  const [address, setAddress] = useState(preferences.aiBaseUrl);
  const [adding, setAdding] = useState(false);
  const provider = preferences.aiProvider;
  const compatible = preferences.aiCompatibleProviders;
  const custom = provider.startsWith('compatible:')
    ? compatible.find((item) => `compatible:${item.id}` === provider)
    : undefined;
  const isBuiltIn =
    provider === 'anthropic' || provider === 'openai' || provider === 'ollama';
  return (
    <SettingGroup title="Integraciones de IA">
      <label className="settings-toggle">
        <input
          type="checkbox"
          checked={preferences.aiEnabled}
          onChange={(event) => void update({ aiEnabled: event.target.checked })}
        />
        Activar la IA
      </label>
      <p className="settings-description">
        InkNote no incluye un proveedor de IA: usas tu propia clave. El texto
        que elijas se envía a ese proveedor y su uso puede tener coste. Con un
        servidor en tu equipo (Ollama, LM Studio), el texto no sale de él.
      </p>
      {preferences.aiEnabled && (
        <>
          <label>
            Proveedor
            <select
              value={provider}
              onChange={(event) => {
                const next = event.target.value;
                if (
                  next === 'anthropic' ||
                  next === 'openai' ||
                  next === 'ollama'
                ) {
                  setModel(defaultAiModels[next]);
                  setAddress('');
                  void update({
                    aiProvider: next,
                    aiModel: defaultAiModels[next],
                    aiBaseUrl: '',
                  });
                } else void update({ aiProvider: next });
              }}
            >
              <option value="auto">Automático</option>
              {builtIn.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
              {compatible.map((item) => (
                <option key={item.id} value={`compatible:${item.id}`}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {provider === 'auto' && (
            <>
              <p className="settings-description">
                Se usa el primer proveedor configurado: Anthropic si tiene
                clave, si no OpenAI, y si no el primer proveedor compatible.
              </p>
              <ProviderKey provider="anthropic" />
            </>
          )}
          {isBuiltIn && (
            <>
              <label>
                Modelo
                <input
                  type="text"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  onBlur={() => void update({ aiModel: model.trim() })}
                />
              </label>
              {provider !== 'anthropic' && (
                <label>
                  Dirección del servidor
                  <input
                    type="url"
                    placeholder={
                      provider === 'ollama'
                        ? 'http://127.0.0.1:11434'
                        : 'https://api.openai.com/v1'
                    }
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    onBlur={() => void update({ aiBaseUrl: address.trim() })}
                  />
                </label>
              )}
              {provider !== 'ollama' && <ProviderKey provider={provider} />}
            </>
          )}
          {custom && (
            <>
              <p className="settings-description">
                {custom.baseUrl}
                {custom.model ? ` · ${custom.model}` : ''}
              </p>
              <ProviderKey provider={provider} />
              <div className="settings-inline-actions">
                <button
                  className="button"
                  type="button"
                  onClick={() =>
                    void update({
                      aiProvider: 'auto',
                      aiCompatibleProviders: compatible.filter(
                        (item) => item.id !== custom.id,
                      ),
                    })
                  }
                >
                  Quitar {custom.name}
                </button>
              </div>
            </>
          )}
          {adding ? (
            <CompatibleProviderForm
              existing={compatible}
              onCancel={() => setAdding(false)}
              onAdd={(entry) => {
                setAdding(false);
                void update({
                  aiCompatibleProviders: [...compatible, entry],
                  aiProvider: `compatible:${entry.id}`,
                });
              }}
            />
          ) : (
            compatible.length < 10 && (
              <div className="settings-inline-actions">
                <button
                  className="button"
                  type="button"
                  onClick={() => setAdding(true)}
                >
                  Añadir proveedor compatible con OpenAI
                </button>
              </div>
            )
          )}
          <label>
            Sugerencias de edición
            <select
              value={preferences.aiSuggestMode}
              onChange={(event) =>
                void update({
                  aiSuggestMode: event.target
                    .value as Preferences['aiSuggestMode'],
                })
              }
            >
              <option value="auto">Automáticas al hacer una pausa</option>
              <option value="manual">Solo cuando las pida (Alt+\)</option>
              <option value="disabled">Desactivadas</option>
            </select>
          </label>
          <p className="settings-description">
            Tab acepta la sugerencia y Esc la descarta. En modo automático, el
            texto cercano al cursor se envía cada vez que haces una pausa.
          </p>
          <label className="settings-toggle">
            <input
              type="checkbox"
              checked={preferences.aiLogging}
              onChange={(event) =>
                void update({ aiLogging: event.target.checked })
              }
            />
            Guardar cada llamada en ai.log (sin el texto de tus notas)
          </label>
        </>
      )}
    </SettingGroup>
  );
}

type GithubState =
  | { step: 'idle'; message?: string }
  | { step: 'code'; userCode: string; verificationUri: string }
  | { step: 'connected'; login: string | null };

const connectErrors = {
  not_configured:
    'Esta versión de InkNote aún no tiene la app de GitHub configurada. Mientras tanto, usa un token personal.',
  failed:
    'No se pudo contactar con GitHub. Revisa tu conexión e inténtalo de nuevo.',
  denied: 'Cancelaste la autorización en GitHub.',
  expired: 'El código caducó. Vuelve a conectar.',
} as const;

// Inkdrop v6: "Connect your GitHub account via OAuth in Preferences →
// Integrations and it works with private repos too."
export function GithubSettings() {
  const getStatus = useWorkspace((state) => state.getGithubTokenStatus);
  const save = useWorkspace((state) => state.setGithubToken);
  const clear = useWorkspace((state) => state.clearGithubToken);
  const connect = useWorkspace((state) => state.connectGithub);
  const waitFor = useWorkspace((state) => state.waitForGithub);
  const cancel = useWorkspace((state) => state.cancelGithubConnect);
  const getAccount = useWorkspace((state) => state.getGithubAccount);
  const [state, setState] = useState<GithubState>({ step: 'idle' });
  const [token, setToken] = useState('');
  useEffect(() => {
    let active = true;
    void getStatus().then(async (result) => {
      if (!active || !result.ok || !result.data) return;
      const account = await getAccount();
      if (active)
        setState({
          step: 'connected',
          login: account.ok ? account.data : null,
        });
    });
    return () => {
      active = false;
    };
  }, [getStatus, getAccount]);
  const start = async () => {
    const started = await connect();
    if (!started.ok || started.data.status !== 'pending') {
      const reason =
        !started.ok || started.data.status === 'pending'
          ? 'failed'
          : started.data.status;
      setState({ step: 'idle', message: connectErrors[reason] });
      return;
    }
    setState({ step: 'code', ...started.data });
    const result = await waitFor();
    if (!result.ok)
      return setState({ step: 'idle', message: connectErrors.failed });
    if (result.data.status === 'connected')
      return setState({ step: 'connected', login: result.data.login });
    setState(
      result.data.status === 'cancelled'
        ? { step: 'idle' }
        : { step: 'idle', message: connectErrors[result.data.status] },
    );
  };
  return (
    <SettingGroup title="GitHub">
      <p className="settings-description">
        Conecta tu cuenta para insertar fragmentos de código, también de
        repositorios privados.
      </p>
      {state.step === 'connected' ? (
        <div className="settings-inline-actions github-account">
          <span>Conectado{state.login ? ` como @${state.login}` : ''}</span>
          <button
            className="button"
            type="button"
            onClick={() => {
              void clear().then((result) => {
                if (result.ok) setState({ step: 'idle' });
              });
            }}
          >
            Desconectar
          </button>
        </div>
      ) : state.step === 'code' ? (
        <div className="github-device-code" role="status">
          <p>
            Se abrió <strong>{state.verificationUri}</strong>. Escribe este
            código y autoriza InkNote:
          </p>
          <code className="github-user-code">{state.userCode}</code>
          <div className="settings-inline-actions">
            <button
              className="button"
              type="button"
              onClick={() => void copyText(state.userCode)}
            >
              Copiar código
            </button>
            <button
              className="button"
              type="button"
              onClick={() => {
                void cancel();
                setState({ step: 'idle' });
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="settings-inline-actions">
            <button
              className="button button--primary"
              type="button"
              onClick={() => void start()}
            >
              Conectar con GitHub
            </button>
          </div>
          {state.message && (
            <p className="settings-error" role="alert">
              {state.message}
            </p>
          )}
          <details className="github-token">
            <summary>Usar un token personal</summary>
            <label>
              Token personal de GitHub
              <input
                type="password"
                autoComplete="off"
                placeholder="ghp_…"
                value={token}
                onChange={(event) => setToken(event.target.value)}
              />
            </label>
            <div className="settings-inline-actions">
              <button
                className="button"
                type="button"
                disabled={!token.trim()}
                onClick={() => {
                  void save(token.trim()).then(async (result) => {
                    setToken('');
                    if (!result.ok) return;
                    const account = await getAccount();
                    setState({
                      step: 'connected',
                      login: account.ok ? account.data : null,
                    });
                  });
                }}
              >
                Guardar token
              </button>
            </div>
          </details>
        </>
      )}
    </SettingGroup>
  );
}
