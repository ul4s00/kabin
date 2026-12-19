import type { KeyValueStore } from '../store/kv';
import type { MemoryStore } from './types';

export class KvMemory implements MemoryStore {
  constructor(private readonly kv: KeyValueStore) {}
  private data(): Record<string, string> { return this.kv.get<Record<string, string>>('memory', {}); }
  get(key: string): string | null { return this.data()[key] ?? null; }
  set(key: string, value: string): void { this.kv.set('memory', { ...this.data(), [key]: value }); }
  all(): Record<string, string> { return { ...this.data() }; }
  remove(key: string): void {
    const d = this.data();
    delete d[key];
    this.kv.set('memory', d);
  }
}
