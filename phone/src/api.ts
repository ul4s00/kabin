/**
 * Kabin sunucusu için küçük HTTP istemcisi. Tipler `src/shared/api.ts`'ten.
 * - Her istekte `Authorization: Bearer <jeton>` ve zaman aşımı.
 * - 401: `onUnauthorized` çağrılır (uygulama eşleştirmeye yönlendirir).
 * - Ağ yok / zaman aşımı / 5xx: GET yanıtları için son bilinen veri
 *   önbellekten döner ve `offline: true` işaretlenir.
 */
import type { ApiError } from '../../src/shared/api';
import { KEY_PREFIX, readJson, writeJson, type StringStore } from './storage';

export type FailureKind = 'unauthorized' | 'timeout' | 'offline' | 'http' | 'unpaired';

export class ApiFailure extends Error {
  /** Sunucunun hata kodu (ör. `ai_not_configured`, `rate_limited`); yoksa null */
  code: string | null = null;
  constructor(readonly kind: FailureKind, message: string, readonly status: number | null = null) {
    super(message);
    this.name = 'ApiFailure';
  }
}

/** Bir GET sonucunun verisi ve ne zaman alındığı. */
export interface Fetched<T> {
  data: T;
  fetchedAt: number;
  /** true: sunucuya ulaşılamadı, veri önbellekten geldi */
  offline: boolean;
}

export type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: string;
  token: string;
  store: StringStore;
  fetch?: FetchFn;
  timeoutMs?: number;
  now?: () => number;
  onUnauthorized?: () => void;
}

export const DEFAULT_TIMEOUT_MS = 8000;
const CACHE_PREFIX = `${KEY_PREFIX}cache.`;

export function normalizeBaseUrl(raw: string): string {
  let url = raw.trim();
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+$/, '');
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;
  private readonly timeoutMs: number;
  private readonly now: () => number;

  constructor(private readonly opts: ApiClientOptions) {
    this.baseUrl = normalizeBaseUrl(opts.baseUrl);
    this.fetchFn = opts.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.now = opts.now ?? (() => Date.now());
  }

  /**
   * GET isteği. `allow404` ise 404 → `data: null`. `cacheKey` verilirse başarılı
   * yanıt saklanır ve ağ hatasında son bilinen veri döner.
   */
  async get<T>(path: string, opts: { cacheKey?: string; allow404?: boolean } = {}): Promise<Fetched<T | null>> {
    try {
      const res = await this.request('GET', path);
      let data: T | null;
      if (res.status === 404) {
        if (!opts.allow404) throw new ApiFailure('http', 'Bulunamadı', 404);
        data = null;
      } else if (res.status === 204) data = null;
      else data = (await res.json()) as T;
      const fetched: Fetched<T | null> = { data, fetchedAt: this.now(), offline: false };
      if (opts.cacheKey) writeJson(this.opts.store, CACHE_PREFIX + opts.cacheKey, { data, fetchedAt: fetched.fetchedAt });
      return fetched;
    } catch (err) {
      if (opts.cacheKey && err instanceof ApiFailure && isTransient(err)) {
        const cached = readJson<{ data: T | null; fetchedAt: number } | null>(this.opts.store, CACHE_PREFIX + opts.cacheKey, null);
        if (cached) return { data: cached.data, fetchedAt: cached.fetchedAt, offline: true };
      }
      throw err;
    }
  }

  /** POST isteği (204 beklenir). Çevrimdışıyken hata fırlatır; önbelleğe alınmaz. */
  async post(path: string, body: unknown): Promise<void> {
    await this.request('POST', path, body);
  }

  /** JSON yanıtlı POST (ör. asistan). Önbelleğe alınmaz; ağ yoksa hata fırlatır. */
  async postJson<T>(path: string, body: unknown): Promise<T> {
    const res = await this.request('POST', path, body);
    try { return (await res.json()) as T; } catch { throw new ApiFailure('http', 'Sunucu yanıtı okunamadı', res.status); }
  }

  /** Önbelleksiz GET; 404 hata sayılır. */
  async getJson<T>(path: string): Promise<T> {
    const res = await this.request('GET', path);
    if (res.status === 404) throw new ApiFailure('http', 'Bulunamadı', 404);
    return (await res.json()) as T;
  }

  private async request(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
    if (!this.baseUrl || !this.opts.token) throw new ApiFailure('unpaired', 'Sunucu adresi ve cihaz jetonu gerekli');
    const ctrl = typeof AbortController === 'undefined' ? null : new AbortController();
    let timedOut = false;
    const headers: Record<string, string> = { Authorization: `Bearer ${this.opts.token}`, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const init: RequestInit = { method, headers, cache: 'no-store' };
    if (body !== undefined) init.body = JSON.stringify(body);
    if (ctrl) init.signal = ctrl.signal;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        ctrl?.abort();
        reject(new ApiFailure('timeout', 'Sunucu zamanında yanıt vermedi'));
      }, this.timeoutMs);
    });

    let res: Response;
    try {
      res = await Promise.race([this.fetchFn(this.baseUrl + path, init), timeout]);
    } catch (err) {
      if (err instanceof ApiFailure) throw err;
      if (timedOut) throw new ApiFailure('timeout', 'Sunucu zamanında yanıt vermedi');
      throw new ApiFailure('offline', 'Sunucuya ulaşılamadı');
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }

    if (res.status === 401) {
      this.opts.onUnauthorized?.();
      throw new ApiFailure('unauthorized', 'Cihaz jetonu geçersiz ya da iptal edilmiş', 401);
    }
    if (res.ok || (res.status === 404 && method === 'GET')) return res;
    const { message, code } = await errorBody(res);
    const failure = new ApiFailure('http', message, res.status);
    failure.code = code;
    throw failure;
  }
}

function isTransient(err: ApiFailure): boolean {
  return err.kind === 'offline' || err.kind === 'timeout' || (err.kind === 'http' && (err.status ?? 0) >= 500);
}

async function errorBody(res: Response): Promise<{ message: string; code: string | null }> {
  try {
    const body = (await res.json()) as Partial<ApiError>;
    const code = typeof body.error === 'string' ? body.error : null;
    if (body.message) return { message: body.message, code };
    if (code) return { message: code, code };
  } catch { /* gövde JSON değil */ }
  return { message: `Sunucu hatası (${res.status})`, code: null };
}

export function clearApiCache(store: StringStore, keys: readonly string[]): void {
  for (const k of keys) store.removeItem(CACHE_PREFIX + k);
}
