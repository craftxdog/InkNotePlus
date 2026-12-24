import * as codemirrorCommands from '@codemirror/commands';
import * as codemirrorLanguage from '@codemirror/language';
import * as codemirrorSearch from '@codemirror/search';
import * as codemirrorState from '@codemirror/state';
import * as codemirrorView from '@codemirror/view';
import React from 'react';
import ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as jsxRuntime from 'react/jsx-runtime';
import type { PluginNativeBundle } from '../../shared/plugins';
import * as eventKit from './event-kit';
import type { InkdropHost } from './inkdrop-env';

type NodeRequire = (id: string) => unknown;
interface NodeModule {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  _cache: Record<string, unknown>;
  createRequire(filename: string): NodeRequire;
}
interface InkdropPlugin {
  config?: unknown;
  activate?(env: unknown): unknown;
  deactivate?(env: unknown): unknown;
}

/** Node's require, present only when the window runs plugins with Node. */
export function nodeRequire(): NodeRequire | null {
  const candidate = (globalThis as { require?: unknown }).require;
  return typeof candidate === 'function' ? (candidate as NodeRequire) : null;
}

// What Inkdrop provides to its plugins from the app itself. CodeMirror must be
// the editor's own copy: extensions from another copy are rejected.
export function hostModules(host: InkdropHost): Record<string, unknown> {
  return {
    inkdrop: host.module(),
    'event-kit': eventKit,
    '@codemirror/state': codemirrorState,
    '@codemirror/view': codemirrorView,
    // The editor already draws the fold arrows. A plugin that adds them for
    // Inkdrop, such as code-fold, would show a second column.
    '@codemirror/language': { ...codemirrorLanguage, foldGutter: () => [] },
    '@codemirror/commands': codemirrorCommands,
    '@codemirror/search': codemirrorSearch,
    react: React,
    'react/jsx-runtime': jsxRuntime,
    'react-dom': ReactDOM,
    'react-dom/client': ReactDOMClient,
  };
}

/** Makes `require` return the host modules first. Returns an undo. */
export function installHostModules(
  require: NodeRequire,
  modules: Record<string, unknown>,
) {
  const Module = require('module') as NodeModule;
  const load = Module._load;
  Module._load = function hostLoad(request, parent, isMain) {
    return Object.hasOwn(modules, request)
      ? modules[request]
      : load.call(this, request, parent, isMain);
  };
  return () => {
    Module._load = load;
  };
}

/**
 * Loads an Inkdrop plugin from its folder and activates it, like Inkdrop:
 * its own dependencies resolve from its node_modules, and its styles apply
 * while it runs. Stopping deactivates it and forgets its modules, so the
 * next start loads the files again.
 */
export async function startNativePlugin(
  bundle: PluginNativeBundle,
  host: InkdropHost,
  require: NodeRequire,
  nonce: string | null,
) {
  const path = require('path') as typeof import('node:path');
  const fs = require('fs') as typeof import('node:fs');
  const Module = require('module') as NodeModule;
  // Node keys its cache by real path (on macOS /var is /private/var).
  const real = fs.realpathSync(bundle.root) + path.sep;
  const forget = () => {
    for (const file of Object.keys(Module._cache))
      if (file.startsWith(real)) delete Module._cache[file];
  };
  const styles = bundle.styles.map((css) => {
    const style = document.createElement('style');
    style.dataset.plugin = bundle.name;
    if (nonce) style.nonce = nonce;
    style.textContent = css;
    document.head.append(style);
    return style;
  });
  const env = host.envFor(bundle.name);
  let plugin: InkdropPlugin | null = null;
  host.activating(bundle.name);
  try {
    const pluginRequire = Module.createRequire(
      path.join(bundle.root, 'package.json'),
    );
    const loaded = pluginRequire(path.resolve(bundle.root, bundle.main)) as
      | (InkdropPlugin & { default?: InkdropPlugin })
      | null;
    plugin = loaded?.default ?? loaded;
    // package.json's configSchema, then the module's own `config`.
    host.registerDefaults(bundle.name, bundle.configSchema);
    host.registerDefaults(bundle.name, plugin?.config);
    await plugin?.activate?.(env);
  } catch (error) {
    styles.forEach((style) => style.remove());
    forget();
    throw error;
  } finally {
    host.activating(null);
  }
  return {
    stop() {
      try {
        plugin?.deactivate?.(env);
      } finally {
        styles.forEach((style) => style.remove());
        forget();
      }
    },
  };
}
