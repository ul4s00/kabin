import type { Unsubscribe } from './types';

/** Küçük, tip güvenli olay yayıcı. */
export class Emitter<T> {
  private readonly listeners = new Set<(value: T) => void>();

  on(fn: (value: T) => void): Unsubscribe {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit(value: T): void {
    for (const fn of Array.from(this.listeners)) fn(value);
  }

  get size(): number { return this.listeners.size; }
}
