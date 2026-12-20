import type {
  ApiError, DeviceInfo, HealthResponse, MaintenanceState, ParkLocation, TripSyncRequest,
  TripSyncResponse, VehicleSnapshot, WebUpdate,
} from '../shared/api';

export type FailureKind = 'config' | 'network' | 'timeout' | 'unauthorized' | 'invalid' | 'server';

/** Sunucu çağrısı hatası. `retryable` kuyruk için: tekrar denemeye değer mi? */
export class ApiFailure extends Error {
  constructor(readonly kind: FailureKind, message: string, readonly status: number | null = null) {
    super(message);
    this.name = 'ApiFailure';
  }
  get retryable(): boolean { return this.kind === 'network' || this.kind === 'timeout' || this.kind === 'server' || this.kind === 'unauthorized'; }
}

/** Hata türünün kullanıcıya gösterilen Türkçe karşılığı. */
export function failureText(f: ApiFailure): string {
  switch (f.kind) {
    case 'config': return 'Sunucu adresi ya da cihaz jetonu yok';
    case 'network': return 'Sunucuya ulaşılamadı';
    case 'timeout': return 'Sunucu zamanında yanıt vermedi';
    case 'unauthorized': return 'Cihaz jetonu geçersiz (401)';
    case 'invalid': return `Sunucu isteği reddetti${f.status ? ` (${f.status})` : ''}`;
    case 'server': return `Sunucu hatası${f.status ? ` (${f.status})` : ''}`;
  }
}

export interface ServerClientOptions {
  baseUrl: () => string | null;
  /** Cihaz jetonu. API anahtarı DEĞİL; AI anahtarları yalnızca sunucuda durur. */
  token: () => string | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export const DEFAULT_TIMEOUT_MS = 10_000;

/** Kabin sunucusu (API v1) istemcisi. Tipler: src/shared/api.ts. */
export class ServerClient {
  constructor(private readonly opts: ServerClientOptions) {}

  get configured(): boolean { return !!this.base() && !!this.opts.token(); }

  private base(): string | null {
    const b = this.opts.baseUrl()?.trim();
    return b ? b.replace(/\/+$/, '') : null;
  }

  /** İstek atar; 2xx dışı her durumu ApiFailure'a çevirir. 204 → null. */
  async request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, auth = true): Promise<T | null> {
    const base = this.base();
    const token = this.opts.token();
    if (!base || (auth && !token)) throw new ApiFailure('config', 'Sunucu ayarlı değil');
    const headers: Record<string, string> = { accept: 'application/json' };
    if (auth && token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    let res: Response;
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${base}${path}`, {
        method, headers, signal: ctrl.signal, body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw ctrl.signal.aborted ? new ApiFailure('timeout', 'Zaman aşımı') : new ApiFailure('network', e instanceof Error ? e.message : 'Ağ hatası');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401) throw new ApiFailure('unauthorized', 'Yetkisiz', 401);
    if (!res.ok) {
      let msg = res.statusText || `HTTP ${res.status}`;
      try { const e = (await res.json()) as Partial<ApiError>; if (typeof e.message === 'string') msg = e.message; } catch { /* gövde yok */ }
      throw new ApiFailure(res.status >= 500 || res.status === 429 || res.status === 408 ? 'server' : 'invalid', msg, res.status);
    }
    if (res.status === 204) return null;
    try { return (await res.json()) as T; } catch { throw new ApiFailure('invalid', 'Yanıt JSON değil', res.status); }
  }

  health(): Promise<HealthResponse | null> { return this.request<HealthResponse>('GET', '/v1/health', undefined, false); }

  async me(): Promise<DeviceInfo> {
    const d = await this.request<DeviceInfo>('GET', '/v1/me');
    if (!d || typeof d.name !== 'string') throw new ApiFailure('invalid', 'Beklenmeyen yanıt');
    return d;
  }

  async postSnapshot(s: VehicleSnapshot): Promise<void> { await this.request('POST', '/v1/snapshot', s); }

  async syncTrips(req: TripSyncRequest): Promise<TripSyncResponse> {
    const r = await this.request<TripSyncResponse>('POST', '/v1/sync/trips', req);
    return r ?? { accepted: 0, duplicates: 0 };
  }

  async putMaintenance(m: Omit<MaintenanceState, 'updatedAt'>): Promise<void> { await this.request('PUT', '/v1/maintenance', m); }

  async postPark(p: ParkLocation): Promise<void> { await this.request('POST', '/v1/park', p); }

  /** Yayınlanmış sürüm yoksa (204) null. */
  webUpdate(): Promise<WebUpdate | null> { return this.request<WebUpdate>('GET', '/v1/update/web'); }
}
