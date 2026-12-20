/** Telefonda saklanan ayarlar: sunucu adresi, cihaz jetonu, veri kaynağı tercihi. */
import { KEY_PREFIX, readJson, writeJson, type StringStore } from './storage';

/** auto: gerçek veri varsa o, yoksa simülasyon */
export type OriginPref = 'auto' | 'real' | 'sim';

export interface Prefs {
  baseUrl: string;
  token: string;
  deviceName: string | null;
  origin: OriginPref;
}

const KEY = `${KEY_PREFIX}prefs`;

export function defaultPrefs(): Prefs {
  // PWA sunucunun /app/ yolundan açılıyorsa sunucu adresi aynı köken olur.
  const sameOrigin = import.meta.env.PROD && typeof location !== 'undefined' && location.pathname.startsWith('/app/') && location.protocol.startsWith('http')
    ? location.origin : '';
  return { baseUrl: sameOrigin, token: '', deviceName: null, origin: 'auto' };
}

export function loadPrefs(store: StringStore): Prefs {
  const saved = readJson<Partial<Prefs>>(store, KEY, {});
  const d = defaultPrefs();
  return {
    baseUrl: typeof saved.baseUrl === 'string' && saved.baseUrl ? saved.baseUrl : d.baseUrl,
    token: typeof saved.token === 'string' ? saved.token : '',
    deviceName: typeof saved.deviceName === 'string' ? saved.deviceName : null,
    origin: saved.origin === 'real' || saved.origin === 'sim' ? saved.origin : 'auto',
  };
}

export function savePrefs(store: StringStore, p: Prefs): void {
  writeJson(store, KEY, p);
}

export function isPaired(p: Prefs): boolean {
  return p.baseUrl.length > 0 && p.token.length > 0;
}
