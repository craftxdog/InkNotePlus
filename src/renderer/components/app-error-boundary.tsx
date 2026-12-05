import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  /** Whether any plugin is active, to offer turning them off. */
  pluginsEnabled: boolean;
  onReload: () => void;
  onDisablePlugins: () => void;
  children: ReactNode;
}

// Last line of defence: an uncaught render error (often from a plugin) would
// otherwise unmount the whole tree and leave an empty window. This keeps a
// way out on screen.
export class AppErrorBoundary extends Component<
  Props,
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('InkNote crashed', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="app-crash" role="alert">
        <h1>InkNote encontró un error</h1>
        <p>
          Tus notas están a salvo. Recarga la ventana para seguir.
          {this.props.pluginsEnabled &&
            ' Si vuelve a pasar, puede ser un plugin: desactívalos y reinicia.'}
        </p>
        <pre className="app-crash-message">{error.message}</pre>
        <div className="app-crash-actions">
          <button
            type="button"
            className="ui primary button"
            onClick={this.props.onReload}
          >
            Recargar
          </button>
          {this.props.pluginsEnabled && (
            <button
              type="button"
              className="ui button"
              onClick={this.props.onDisablePlugins}
            >
              Desactivar los plugins
            </button>
          )}
        </div>
      </main>
    );
  }
}
