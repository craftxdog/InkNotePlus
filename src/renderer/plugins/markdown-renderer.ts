import { createContext, type ComponentType } from 'react';

// Inkdrop's `markdownRenderer`: plugins push remark or rehype plugins into
// these lists (or assign new ones) and the preview renders with them.
type PluginList = unknown[];
interface EmbeddingProvider {
  id: string;
  test(url: string): boolean;
  getComponent(): ComponentType<{ href?: string }>;
}

export function createMarkdownRenderer() {
  let version = 0;
  const listeners = new Set<() => void>();
  const changed = () => {
    version++;
    for (const listener of Array.from(listeners)) listener();
  };
  // Pushing into the array or assigning an index counts as a change.
  const observed = (items: PluginList) =>
    new Proxy([...items], {
      set(target, key, value) {
        Reflect.set(target, key, value);
        changed();
        return true;
      },
      deleteProperty(target, key) {
        Reflect.deleteProperty(target, key);
        changed();
        return true;
      },
    });
  // Code languages (and `inline_math`) that a plugin renders with its own
  // React component, such as the math plugin.
  const codeComponents = new Proxy({} as Record<string, unknown>, {
    set(target, key, value) {
      Reflect.set(target, key, value);
      changed();
      return true;
    },
    deleteProperty(target, key) {
      Reflect.deleteProperty(target, key);
      changed();
      return true;
    },
  });
  let remark = observed([]);
  let rehype = observed([]);
  // Inkdrop's embeddings: a link alone in its paragraph shows its content.
  const providers = new Map<string, EmbeddingProvider>();
  const embeddings = {
    register(provider: EmbeddingProvider) {
      providers.set(provider.id, provider);
      changed();
    },
    unregister(id: string) {
      if (providers.delete(id)) changed();
    },
  };
  const markdownRenderer = {
    embeddings,
    remarkCodeComponents: codeComponents,
    // What the preview tells code components; InkNote has no print mode.
    Context: createContext({ printMode: false }),
    get remarkPlugins() {
      return remark;
    },
    set remarkPlugins(items: PluginList) {
      remark = observed(items);
      changed();
    },
    get rehypePlugins() {
      return rehype;
    },
    set rehypePlugins(items: PluginList) {
      rehype = observed(items);
      changed();
    },
  };
  return {
    markdownRenderer,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    version: () => version,
    embedding(url: string) {
      for (const provider of providers.values()) {
        try {
          if (provider.test(url)) return provider.getComponent();
        } catch {
          // A failing provider leaves the link as it is.
        }
      }
      return null;
    },
    codeComponent: (language: string) => codeComponents[language] ?? null,
  };
}

export const pluginMarkdown = createMarkdownRenderer();
