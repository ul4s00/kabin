/** Basit anahtar-değer deposu. Tarayıcıda localStorage, testte bellek. */
export interface KeyValueStore {
  get<T>(key: string, fallback: T): T;
  set<T>(key: string, value: T): void;
  remove(key: string): void;
}

export class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();
  get<T>(key: string, fallback: T): T {
    const raw = this.map.get(key);
    if (raw === undefined) return fallback;
    try { return JSON.parse(raw) as T; } catch { return fallback; }
  }
  set<T>(key: string, value: T): void { this.map.set(key, JSON.stringify(value)); }
  remove(key: string): void { this.map.delete(key); }
}

/** Depolama kotası dolu ya da kapalı olsa bile uygulama çökmemeli. */
export class LocalStorageStore implements KeyValueStore {
  constructor(private readonly prefix = 'kabin.') {}
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(this.prefix + key);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch { return fallback; }
  }
  set<T>(key: string, value: T): void {
    try { localStorage.setItem(this.prefix + key, JSON.stringify(value)); } catch { /* kota */ }
  }
  remove(key: string): void {
    try { localStorage.removeItem(this.prefix + key); } catch { /* yok say */ }
  }
}

/** Gerçek ve simülasyon verisini ayrı anahtar alanlarında tutar. */
export function scoped(store: KeyValueStore, scope: string): KeyValueStore {
  return {
    get: (k, f) => store.get(`${scope}.${k}`, f),
    set: (k, v) => store.set(`${scope}.${k}`, v),
    remove: (k) => store.remove(`${scope}.${k}`),
  };
}
