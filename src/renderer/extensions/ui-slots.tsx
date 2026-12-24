import { Component, createContext, useContext, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { UiRegistry, type UiLayout } from './ui-registry';

const UiContext = createContext<UiRegistry | null>(null);
export function UiProvider({
  registry,
  children,
}: {
  registry: UiRegistry;
  children: ReactNode;
}) {
  return <UiContext value={registry}>{children}</UiContext>;
}
/** The window's layout registry, which native plugins also extend. */
export function useUiRegistry() {
  return useContext(UiContext);
}
const noStore = createStore(() => ({ revision: 0 }));
/** A component a plugin registered to replace one of InkNote's views. */
export function usePluginComponent(name: string) {
  const registry = useContext(UiContext);
  useStore(registry?.store ?? noStore, (state) => state.revision);
  return registry?.getComponentClass(name);
}
export function UiSlot({ name }: { name: UiLayout }) {
  const registry = useContext(UiContext);
  if (!registry) return null;
  return <RegisteredSlot registry={registry} name={name} />;
}
function RegisteredSlot({
  registry,
  name,
}: {
  registry: UiRegistry;
  name: UiLayout;
}) {
  useStore(registry.store, (state) => state.revision);
  return registry
    .getLayout(name)
    .map(({ name: componentName, component: View }) => (
      <ExtensionBoundary key={`${name}/${componentName}`}>
        <View />
      </ExtensionBoundary>
    ));
}
export class ExtensionBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <span role="alert" className="extension-error">
        No se pudo cargar el componente.
      </span>
    ) : (
      this.props.children
    );
  }
}
