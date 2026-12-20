import { SENSOR_KEYS, type ConnectionState, type ConnectionStatus, type DataOrigin, type TelemetrySample } from '../core/types';
import type { MediaState } from './PlatformBridge';

/**
 * Android → arayüz olayları (docs/ANDROID_KOPRU.md). Kotlin tarafı
 * `kabin:native` CustomEvent'i yollar; `detail = { type, payload }`.
 * Burada her yük doğrulanır: bozuk/eksik olay sessizce reddedilir, uygulama çökmez.
 */
export interface NativeLocation { lat: number; lon: number; accuracyM: number | null; at: number }

export interface NativeEventMap {
  'obd.sample': TelemetrySample;
  'obd.status': ConnectionStatus;
  'obd.dtcs': { stored: string[]; pending: string[] };
  'media.state': MediaState | null;
  ignition: { on: boolean };
  night: { on: boolean };
  network: { online: boolean };
  'speech.result': { text: string };
  'speech.error': { error: string };
}

export type NativeEventType = keyof NativeEventMap;
export type NativeEvent = { [K in NativeEventType]: { type: K; payload: NativeEventMap[K] } }[NativeEventType];

export const NATIVE_EVENT = 'kabin:native';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? v : null);
const strArr = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null);
const isOrigin = (v: unknown): v is DataOrigin => v === 'real' || v === 'sim';
const STATES: readonly ConnectionState[] = ['disconnected', 'connecting', 'connected', 'error'];

/** Köprüden gelen JSON dizesini güvenle çözer; bozuksa `undefined`. */
export function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return undefined;
  try { return JSON.parse(raw) as unknown; } catch { return undefined; }
}

export function parseSample(v: unknown): TelemetrySample | null {
  if (!isObj(v) || num(v.t) === null || !isOrigin(v.origin)) return null;
  const s = { t: v.t as number, origin: v.origin } as TelemetrySample;
  for (const k of SENSOR_KEYS) s[k] = num(v[k]);
  return s;
}

export function parseStatus(v: unknown): ConnectionStatus | null {
  if (!isObj(v) || !isOrigin(v.origin) || !STATES.includes(v.state as ConnectionState)) return null;
  const st: ConnectionStatus = { state: v.state as ConnectionState, origin: v.origin };
  if (typeof v.detail === 'string') st.detail = v.detail;
  return st;
}

export function parseMedia(v: unknown): MediaState | null | undefined {
  if (v === null) return null;
  if (!isObj(v) || typeof v.title !== 'string') return undefined;
  return {
    title: v.title,
    artist: typeof v.artist === 'string' ? v.artist : '',
    source: typeof v.source === 'string' ? v.source : '',
    playing: v.playing === true,
    positionS: num(v.positionS) ?? 0,
    durationS: Math.max(1, num(v.durationS) ?? 1),
  };
}

export function parseLocation(v: unknown): NativeLocation | null {
  if (!isObj(v)) return null;
  const lat = num(v.lat), lon = num(v.lon);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon, accuracyM: num(v.accuracyM), at: num(v.at) ?? Date.now() };
}

function flag(v: unknown, key: string): boolean | null {
  return isObj(v) && typeof v[key] === 'boolean' ? (v[key] as boolean) : null;
}

/** `detail` nesnesini (ya da JSON dizesini) doğrulanmış olaya çevirir. */
export function parseNativeEvent(detail: unknown): NativeEvent | null {
  const d = typeof detail === 'string' ? parseJson(detail) : detail;
  if (!isObj(d) || typeof d.type !== 'string') return null;
  const p = d.payload;
  switch (d.type) {
    case 'obd.sample': { const s = parseSample(p); return s && { type: 'obd.sample', payload: s }; }
    case 'obd.status': { const s = parseStatus(p); return s && { type: 'obd.status', payload: s }; }
    case 'obd.dtcs': {
      if (!isObj(p)) return null;
      const stored = strArr(p.stored), pending = strArr(p.pending);
      return stored && pending ? { type: 'obd.dtcs', payload: { stored, pending } } : null;
    }
    case 'media.state': { const m = parseMedia(p); return m === undefined ? null : { type: 'media.state', payload: m }; }
    case 'ignition': case 'night': {
      const on = flag(p, 'on');
      return on === null ? null : { type: d.type, payload: { on } };
    }
    case 'network': { const online = flag(p, 'online'); return online === null ? null : { type: 'network', payload: { online } }; }
    case 'speech.result': return isObj(p) && typeof p.text === 'string' ? { type: 'speech.result', payload: { text: p.text } } : null;
    case 'speech.error': return isObj(p) && typeof p.error === 'string' ? { type: 'speech.error', payload: { error: p.error } } : null;
    default: return null;
  }
}
