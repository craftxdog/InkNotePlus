import { createContext } from 'react';

// Inkdrop's `markdownRenderer`: plugins push remark or rehype plugins into
// these lists (or assign new ones) and the preview renders with them.
type PluginList = unknown[];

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
  const markdownRenderer = {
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
    codeComponent: (language: string) => codeComponents[language] ?? null,
  };
}

export const pluginMarkdown = createMarkdownRenderer();
