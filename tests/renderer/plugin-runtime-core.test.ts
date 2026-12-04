// @vitest-environment jsdom
import { EditorState, StateField } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it, vi } from 'vitest';
import {
  CompositeDisposable,
  Disposable,
  Emitter,
} from '../../src/renderer/plugins/event-kit';
import { createEditorRegistry } from '../../src/renderer/plugins/editor-registry';
import { createMarkdownRenderer } from '../../src/renderer/plugins/markdown-renderer';

describe('event-kit compatibility', () => {
  it('disposes once, including subclasses that pass their own cleanup', () => {
    const cleanup = vi.fn();
    class Editor extends Disposable {
      constructor() {
        super(() => cleanup());
      }
    }
    const editor = new Editor();
    editor.dispose();
    editor.dispose();
    expect(cleanup).toHaveBeenCalledTimes(1);
    const all = new CompositeDisposable(new Disposable(cleanup));
    all.add(new Disposable(cleanup));
    all.dispose();
    expect(cleanup).toHaveBeenCalledTimes(3);
    // Items added after disposal are disposed at once.
    all.add(new Disposable(cleanup));
    expect(cleanup).toHaveBeenCalledTimes(4);
  });

  it('emits events to subscribers until they unsubscribe', () => {
    const emitter = new Emitter();
    const seen = vi.fn();
    const subscription = emitter.on('change', seen);
    emitter.emit('change', 1);
    subscription.dispose();
    emitter.emit('change', 2);
    expect(seen.mock.calls).toEqual([[1]]);
  });
});

describe('editor registry', () => {
  const counter = StateField.define({
    create: () => 'plugin',
    update: (value) => value,
  });
  const make = (registry: ReturnType<typeof createEditorRegistry>) =>
    new EditorView({
      parent: document.body,
      state: EditorState.create({ extensions: [registry.extension()] }),
    });

  it('tracks the active editor and announces loads and unloads', () => {
    const registry = createEditorRegistry();
    const loaded = vi.fn();
    const unloaded = vi.fn();
    registry.onLoad(loaded);
    registry.onUnload(unloaded);
    const view = make(registry);
    expect(registry.active()).toBeNull();
    registry.loaded(view);
    expect(registry.active()).toBe(view);
    expect(loaded).toHaveBeenCalledWith(view);
    registry.unloaded(view);
    expect(registry.active()).toBeNull();
    expect(unloaded).toHaveBeenCalledWith(view);
  });

  it('adds plugin extensions to the open editor and to editors created later', () => {
    const registry = createEditorRegistry();
    const first = make(registry);
    registry.loaded(first);
    registry.addExtension(counter);
    expect(first.state.field(counter, false)).toBe('plugin');
    const second = make(registry);
    expect(second.state.field(counter, false)).toBe('plugin');
    registry.loaded(second);
    registry.removeExtension(counter);
    expect(second.state.field(counter, false)).toBeUndefined();
  });
});

describe('markdown renderer', () => {
  it('announces plugins pushed into or assigned to its lists', () => {
    const renderer = createMarkdownRenderer();
    const changed = vi.fn();
    renderer.subscribe(changed);
    const plugin = () => () => {};
    renderer.markdownRenderer.remarkPlugins.push(plugin);
    expect(renderer.markdownRenderer.remarkPlugins).toEqual([plugin]);
    expect(changed).toHaveBeenCalled();
    const before = renderer.version();
    renderer.markdownRenderer.remarkPlugins =
      renderer.markdownRenderer.remarkPlugins.filter((item) => item !== plugin);
    expect(renderer.markdownRenderer.remarkPlugins).toEqual([]);
    expect(renderer.version()).toBeGreaterThan(before);
  });
});
