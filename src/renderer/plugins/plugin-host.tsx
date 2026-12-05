import { ContextMenu, type ContextAction } from '../components/context-menu';
import { useEffect, useMemo, useRef, useState } from 'react';
import { pluginHostUrl, type PluginBundle } from '../../shared/plugins';
import type { InkNoteApi } from '../../preload/api';
import { useWorkspace, useWorkspaceStore } from '../state/workspace-context';
import type { UiRegistry } from '../extensions/ui-registry';
import { useUiRegistry } from '../extensions/ui-slots';
import { createPluginBroker } from './plugin-broker';
import type { WorkspaceStoreApi } from '../state/workspace-store';
import { editorRegistry } from './editor-registry';
import { createInkdropHost, type InkdropHost } from './inkdrop-env';
import { pluginMarkdown } from './markdown-renderer';
import {
  hostModules,
  installHostModules,
  nodeRequire,
  startNativePlugin,
} from './native-plugins';

const activationTimeout = 15_000;

function PluginFrame({ name, api }: { name: string; api: InkNoteApi }) {
  const store = useWorkspaceStore();
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    let bundle: PluginBundle | null = null;
    const broker = createPluginBroker({ store, api, plugin: name });
    const state = () => store.getState();
    const post = (message: unknown) =>
      frame.current?.contentWindow?.postMessage(message, '*');
    const timer = setTimeout(
      () =>
        state().setPluginStatus(name, 'El plugin tardó demasiado en iniciar.'),
      activationTimeout,
    );
    const stopRunner = state().registerPluginRunner(name, (command) =>
      post({ type: 'command', name: command }),
    );
    async function onMessage(event: MessageEvent) {
      // Only this frame may speak for this plugin.
      if (!frame.current || event.source !== frame.current.contentWindow)
        return;
      const message = event.data as Record<string, unknown>;
      if (message.type === 'ready') {
        const loaded = await api.plugins.load(name);
        bundle = loaded.ok ? loaded.data : null;
        if (!bundle) {
          clearTimeout(timer);
          state().setPluginStatus(name, 'No se pudo leer el plugin.');
          return;
        }
        state().setPluginKeymap(name, bundle.keymap);
        post({ type: 'start', bundle });
      } else if (message.type === 'started') {
        clearTimeout(timer);
        state().setPluginStatus(name, null);
      } else if (message.type === 'failed') {
        clearTimeout(timer);
        state().setPluginStatus(name, String(message.message).slice(0, 300));
      } else if (message.type === 'commands') {
        state().addPluginCommands(
          name,
          (message.names as unknown[]).map(String),
        );
      } else if (message.type === 'commands-removed') {
        state().removePluginCommands(
          name,
          (message.names as unknown[]).map(String),
        );
      } else if (message.type === 'request') {
        const id = message.id;
        try {
          const value = await broker(String(message.method), message.params);
          post({ type: 'response', id, ok: true, value });
        } catch (error) {
          post({
            type: 'response',
            id,
            ok: false,
            error: error instanceof Error ? error.message : 'Error',
          });
        }
      }
    }
    const listener = (event: MessageEvent) => void onMessage(event);
    window.addEventListener('message', listener);
    return () => {
      clearTimeout(timer);
      post({ type: 'stop' });
      window.removeEventListener('message', listener);
      stopRunner();
      state().clearPlugin(name);
    };
  }, [api, name, store]);
  return (
    <iframe
      ref={frame}
      className="plugin-frame"
      title={`Plugin ${name}`}
      src={pluginHostUrl}
      sandbox="allow-scripts"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}

// One Inkdrop environment per window, shared by every native plugin. It also
// becomes the global `inkdrop` that Inkdrop plugins may use directly.
let nativeHost: { store: WorkspaceStoreApi; host: InkdropHost } | null = null;
function nativeHostFor(
  store: WorkspaceStoreApi,
  api: InkNoteApi,
  ui: UiRegistry | null,
) {
  const require = nodeRequire();
  if (!require) return null;
  if (nativeHost?.store === store) return nativeHost.host;
  const host = createInkdropHost({
    store,
    api,
    editors: editorRegistry,
    renderer: pluginMarkdown,
    ui: ui ?? undefined,
    storage: (() => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    })(),
  });
  installHostModules(require, hostModules(host));
  (window as unknown as { inkdrop: unknown }).inkdrop = host.module();
  nativeHost = { store, host };
  return host;
}

function NativePlugin({
  name,
  api,
  host,
}: {
  name: string;
  api: InkNoteApi;
  host: InkdropHost;
}) {
  const store = useWorkspaceStore();
  useEffect(() => {
    const require = nodeRequire();
    if (!require) return;
    const state = () => store.getState();
    let active = true;
    let running: { stop(): void } | null = null;
    void (async () => {
      const loaded = await api.plugins.loadNative(name);
      if (!active) return;
      if (!loaded.ok || !loaded.data) {
        state().setPluginStatus(name, 'No se pudo leer el plugin.');
        return;
      }
      state().setPluginKeymap(name, loaded.data.keymap);
      try {
        const started = await startNativePlugin(
          loaded.data,
          host,
          require,
          state().styleNonce,
        );
        if (!active) started.stop();
        else {
          running = started;
          state().setPluginStatus(name, null);
        }
      } catch (error) {
        if (active)
          state().setPluginStatus(
            name,
            (error instanceof Error ? error.message : String(error)).slice(
              0,
              300,
            ),
          );
      }
    })();
    return () => {
      active = false;
      try {
        running?.stop();
      } finally {
        host.disposePlugin(name);
        state().clearPlugin(name);
      }
    };
  }, [api, host, name, store]);
  return null;
}

export function PluginHost() {
  const enabled = useWorkspace((state) => state.preferences.enabledPlugins);
  const init = useWorkspace((state) => state.preferences.initScriptEnabled);
  const api = useWorkspace((state) => state.pluginApi);
  const names = useMemo(
    () => [...new Set([...enabled, ...(init ? ['init'] : [])])],
    [enabled, init],
  );
  const store = useWorkspaceStore();
  // With Node in the window (plugins enabled at startup) plugins run natively,
  // as in Inkdrop; otherwise they keep running in isolated frames.
  const ui = useUiRegistry();
  const host = useMemo(() => nativeHostFor(store, api, ui), [store, api, ui]);
  return (
    <>
      {names.map((name) =>
        host ? (
          <NativePlugin key={name} name={name} api={api} host={host} />
        ) : (
          <PluginFrame key={name} name={name} api={api} />
        ),
      )}
      {host && <PluginContextMenu host={host} />}
      <PluginNotices />
    </>
  );
}

/** Context menu items that plugins add with `inkdrop.contextMenu.add`. */
export function PluginContextMenu({
  host,
}: {
  host: Pick<InkdropHost, 'contextMenuFor'>;
}) {
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    actions: ContextAction[];
  } | null>(null);
  useEffect(() => {
    const open = (event: MouseEvent) => {
      // InkNote's own menus (notes, notebooks) keep their right-click.
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const actions = host.contextMenuFor(event.target, event);
      if (!actions.length) return;
      event.preventDefault();
      setMenu({ x: event.clientX, y: event.clientY, actions });
    };
    document.addEventListener('contextmenu', open);
    return () => document.removeEventListener('contextmenu', open);
  }, [host]);
  if (!menu) return null;
  return (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      actions={menu.actions}
      onClose={() => setMenu(null)}
    />
  );
}

function PluginNotices() {
  const notices = useWorkspace((state) => state.pluginNotices);
  const dismiss = useWorkspace((state) => state.dismissPluginNotice);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!notices.length) return;
    const timer = setTimeout(() => {
      dismiss(notices[0].id);
      setNow((value) => value + 1);
    }, 6000);
    return () => clearTimeout(timer);
  }, [dismiss, notices, now]);
  if (!notices.length) return null;
  return (
    <div className="plugin-notices" role="status" aria-live="polite">
      {notices.map(({ id, plugin, level, message, detail }) => (
        <div className="plugin-notice" data-level={level} key={id}>
          <strong>{plugin}</strong>
          <span>{message}</span>
          {detail && <small>{detail}</small>}
          <button
            className="button"
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => dismiss(id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
