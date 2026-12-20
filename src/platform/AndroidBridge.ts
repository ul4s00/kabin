import type { MediaCommand } from '../core/assistant/types';
import { Emitter } from '../core/events';
import { SENSOR_KEYS, type ConnectionStatus, type SensorKey, type Unsubscribe } from '../core/types';
import {
  NATIVE_EVENT, parseJson, parseLocation, parseMedia, parseNativeEvent, parseStatus,
  type NativeEvent, type NativeEventMap, type NativeEventType, type NativeLocation,
} from './nativeEvents';
import type { AppEntry, MediaState, NavTarget, PlatformBridge } from './PlatformBridge';

/** Kotlin kabuğunun WebView'e eklediği nesne (docs/ANDROID_KOPRU.md, sürüm 1). */
export interface KabinAndroidApi {
  bridgeVersion(): string;
  listApps(): string;
  launchApp(pkg: string): boolean;
  navTargets(): string;
  navigate(destination: string, pkgOrEmpty: string): boolean;
  mediaState(): string;
  mediaCommand(cmd: string): void;
  isOnline(): boolean;
  lastLocation(): string;
  obdStart(): void;
  obdStop(): void;
  obdStatus(): string;
  obdSupported(): string;
  obdReadDtcs(): void;
  speak(text: string): void;
  listen(): void;
}

/** `window` ya da testte sahte bir EventTarget. */
export interface BridgeHost {
  KabinAndroid?: unknown;
  addEventListener(type: string, fn: (e: Event) => void): void;
  removeEventListener(type: string, fn: (e: Event) => void): void;
}

export const BRIDGE_VERSION = '1';

/** Köprü varsa ve sürümü uyuyorsa onu döndürür; yoksa null (tarayıcı taklidine düşülür). */
export function detectAndroid(host: BridgeHost): KabinAndroidApi | null {
  const api = host.KabinAndroid as Partial<KabinAndroidApi> | undefined;
  if (!api || typeof api.bridgeVersion !== 'function') return null;
  try { return String(api.bridgeVersion()) === BRIDGE_VERSION ? (api as KabinAndroidApi) : null; } catch { return null; }
}

const DEFAULT_APP_COLOR = '#5B6770';

/**
 * `window.KabinAndroid` için ince, hataya dayanıklı sarmalayıcı. PlatformBridge
 * sözleşmesini uygular; ayrıca OBD, konum ve yerel olayları tipli sunar.
 * Yerel çağrı istisna atarsa ya da bozuk JSON dönerse güvenli varsayılan döner.
 */
export class AndroidBridge implements PlatformBridge {
  readonly kind = 'android' as const;
  /** Doğrulamadan geçemeyen olay sayısı (tanılama için) */
  rejectedEvents = 0;
  private readonly emitters = new Map<NativeEventType, Emitter<unknown>>();
  private mediaCache: MediaState | null;
  private onlineCache: boolean | null = null;
  private readonly listener = (e: Event) => this.receive((e as CustomEvent<unknown>).detail);

  constructor(private readonly api: KabinAndroidApi, private readonly host: BridgeHost) {
    this.mediaCache = parseMedia(parseJson(this.call(() => api.mediaState(), 'null'))) ?? null;
    host.addEventListener(NATIVE_EVENT, this.listener);
  }

  dispose(): void { this.host.removeEventListener(NATIVE_EVENT, this.listener); }

  /** Tipli yerel olay aboneliği. */
  on<K extends NativeEventType>(type: K, fn: (payload: NativeEventMap[K]) => void): Unsubscribe {
    let em = this.emitters.get(type);
    if (!em) { em = new Emitter<unknown>(); this.emitters.set(type, em); }
    return em.on(fn as (v: unknown) => void);
  }

  private receive(detail: unknown): void {
    const ev: NativeEvent | null = parseNativeEvent(detail);
    if (!ev) { this.rejectedEvents++; return; }
    if (ev.type === 'media.state') this.mediaCache = ev.payload;
    if (ev.type === 'network') this.onlineCache = ev.payload.online;
    this.emitters.get(ev.type)?.emit(ev.payload);
  }

  private call<T>(fn: () => T, fallback: T): T {
    try { const v = fn(); return v === undefined || v === null ? fallback : v; } catch { return fallback; }
  }

  // ---- PlatformBridge ----
  async listApps(): Promise<AppEntry[]> {
    const raw = parseJson(this.call(() => this.api.listApps(), '[]'));
    if (!Array.isArray(raw)) return [];
    const out: AppEntry[] = [];
    for (const a of raw as unknown[]) {
      if (typeof a !== 'object' || a === null) continue;
      const r = a as Record<string, unknown>;
      if (typeof r.id !== 'string' || typeof r.label !== 'string') continue;
      out.push({
        id: r.id, label: r.label, system: r.system === true,
        color: typeof r.color === 'string' ? r.color : DEFAULT_APP_COLOR,
        glyph: typeof r.glyph === 'string' ? r.glyph : r.label.slice(0, 2).toUpperCase(),
      });
    }
    return out;
  }

  async launchApp(id: string): Promise<boolean> { return this.call(() => this.api.launchApp(id), false) === true; }

  async navTargets(): Promise<NavTarget[]> {
    const raw = parseJson(this.call(() => this.api.navTargets(), '[]'));
    if (!Array.isArray(raw)) return [];
    return (raw as unknown[]).filter((t): t is NavTarget =>
      typeof t === 'object' && t !== null && typeof (t as NavTarget).id === 'string' && typeof (t as NavTarget).label === 'string')
      .map((t) => ({ id: t.id, label: t.label }));
  }

  async navigate(destination: string, targetId?: string): Promise<boolean> {
    return this.call(() => this.api.navigate(destination, targetId ?? ''), false) === true;
  }

  media(): MediaState | null { return this.mediaCache ? { ...this.mediaCache } : null; }
  mediaCommand(cmd: MediaCommand): void { this.call(() => this.api.mediaCommand(cmd), undefined); }
  onMedia(fn: (m: MediaState | null) => void): Unsubscribe { return this.on('media.state', fn); }

  online(): boolean {
    if (this.onlineCache !== null) return this.onlineCache;
    return this.call(() => this.api.isOnline(), true) === true;
  }

  // ---- Android'e özgü ----
  lastLocation(): NativeLocation | null { return parseLocation(parseJson(this.call(() => this.api.lastLocation(), 'null'))); }

  obdStart(): void { this.call(() => this.api.obdStart(), undefined); }
  obdStop(): void { this.call(() => this.api.obdStop(), undefined); }
  obdReadDtcs(): void { this.call(() => this.api.obdReadDtcs(), undefined); }
  obdStatus(): ConnectionStatus | null { return parseStatus(parseJson(this.call(() => this.api.obdStatus(), 'null'))); }
  obdSupported(): SensorKey[] {
    const raw = parseJson(this.call(() => this.api.obdSupported(), '[]'));
    return Array.isArray(raw) ? SENSOR_KEYS.filter((k) => (raw as unknown[]).includes(k)) : [];
  }

  speak(text: string): void { this.call(() => this.api.speak(text), undefined); }
  listen(): void { this.call(() => this.api.listen(), undefined); }
}
