// The parts of the `event-kit` package that Inkdrop hands to its plugins.
// https://github.com/atom/event-kit

interface DisposableLike {
  dispose(): void;
}

export class Disposable implements DisposableLike {
  private disposed = false;
  private readonly action?: () => void;
  constructor(action?: () => void) {
    this.action = action;
  }
  static isDisposable(value: unknown): value is DisposableLike {
    return !!value && typeof (value as DisposableLike).dispose === 'function';
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.action?.();
  }
}

export class CompositeDisposable implements DisposableLike {
  private readonly items = new Set<DisposableLike>();
  private disposed = false;
  constructor(...items: DisposableLike[]) {
    this.add(...items);
  }
  add(...items: DisposableLike[]) {
    // Like event-kit, anything added after disposal is disposed at once.
    for (const item of items)
      if (this.disposed) item.dispose();
      else this.items.add(item);
  }
  remove(item: DisposableLike) {
    this.items.delete(item);
  }
  delete(item: DisposableLike) {
    this.remove(item);
  }
  clear() {
    this.items.clear();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const item of this.items) item.dispose();
    this.items.clear();
  }
}

export class Emitter<T = unknown> implements DisposableLike {
  private readonly handlers = new Map<string, Set<(value: T) => void>>();
  on(name: string, handler: (value: T) => void) {
    const set = this.handlers.get(name) ?? new Set();
    set.add(handler);
    this.handlers.set(name, set);
    return new Disposable(() => set.delete(handler));
  }
  once(name: string, handler: (value: T) => void) {
    const subscription = this.on(name, (value) => {
      subscription.dispose();
      handler(value);
    });
    return subscription;
  }
  emit(name: string, value?: T) {
    for (const handler of Array.from(this.handlers.get(name) ?? []))
      handler(value as T);
  }
  dispose() {
    this.handlers.clear();
  }
}
