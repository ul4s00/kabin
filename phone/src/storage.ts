/**
 * localStorage sarmalayıcısı. Safari gizli sekmede, kota dolunca ya da kısıtlı
 * çerçevede localStorage hata fırlatabilir; her erişim try/catch içinde ve
 * erişilemezse bellek içi depoya düşülür.
 */
export interface StringStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStringStore implements StringStore {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

class SafeLocalStore implements StringStore {
  private readonly fallback = new MemoryStringStore();
  getItem(key: string): string | null {
    try { return window.localStorage.getItem(key); } catch { return this.fallback.getItem(key); }
  }
  setItem(key: string, value: string): void {
    try { window.localStorage.setItem(key, value); } catch { this.fallback.setItem(key, value); }
  }
  removeItem(key: string): void {
    try { window.localStorage.removeItem(key); } catch { /* yok say */ }
    this.fallback.removeItem(key);
  }
}

export function browserStore(): StringStore {
  return typeof window === 'undefined' ? new MemoryStringStore() : new SafeLocalStore();
}

export function readJson<T>(store: StringStore, key: string, fallback: T): T {
  const raw = store.getItem(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export function writeJson(store: StringStore, key: string, value: unknown): void {
  try { store.setItem(key, JSON.stringify(value)); } catch { /* kota: önbellek isteğe bağlı */ }
}

export const KEY_PREFIX = 'kabin.phone.';
