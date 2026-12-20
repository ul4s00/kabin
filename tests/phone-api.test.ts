import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiFailure, normalizeBaseUrl, type FetchFn } from '../phone/src/api';
import { ApiBackend } from '../phone/src/backend';
import { MemoryStringStore } from '../phone/src/storage';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function client(fetchFn: FetchFn, store = new MemoryStringStore(), extra: { timeoutMs?: number; onUnauthorized?: () => void; now?: () => number } = {}) {
  return new ApiClient({ baseUrl: 'https://kabin.example:8787/', token: 'tok', store, fetch: fetchFn, ...extra });
}

describe('telefon API istemcisi', () => {
  it('başarılı GET: jeton başlığı, adres ve veri', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const c = client(async (url, init) => { calls.push({ url, init }); return json(200, { id: 'd1', name: 'iPhone', kind: 'phone', createdAt: '2026-01-01' }); },
      undefined, { now: () => 1000 });
    const r = await c.get<{ name: string }>('/v1/me');
    expect(r).toEqual({ data: { id: 'd1', name: 'iPhone', kind: 'phone', createdAt: '2026-01-01' }, fetchedAt: 1000, offline: false });
    expect(calls[0]?.url).toBe('https://kabin.example:8787/v1/me');
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('404 izinliyse null, değilse hata', async () => {
    const c = client(async () => json(404, { error: 'not_found', message: 'yok' }));
    expect((await c.get('/v1/snapshot?origin=real', { allow404: true })).data).toBeNull();
    await expect(c.get('/v1/trips')).rejects.toMatchObject({ kind: 'http', status: 404 });
  });

  it('401: onUnauthorized çağrılır ve önbelleğe düşülmez', async () => {
    const store = new MemoryStringStore();
    await client(async () => json(200, { ok: 1 }), store).get('/v1/park', { cacheKey: 'park' });
    const onUnauthorized = vi.fn();
    const c = client(async () => json(401, { error: 'unauthorized', message: 'x' }), store, { onUnauthorized });
    await expect(c.get('/v1/park', { cacheKey: 'park' })).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('zaman aşımı: önbellek yoksa timeout hatası', async () => {
    const c = client((_url, init) => new Promise((_res, rej) => {
      init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    }), undefined, { timeoutMs: 20 });
    const err = await c.get('/v1/me').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect((err as ApiFailure).kind).toBe('timeout');
  });

  it('çevrimdışı: son bilinen veri önbellekten, offline işaretiyle', async () => {
    const store = new MemoryStringStore();
    let t = 5000;
    await client(async () => json(200, { lat: 41, lon: 29 }), store, { now: () => t }).get('/v1/park', { cacheKey: 'park' });
    t = 9000;
    const r = await client(async () => { throw new TypeError('Load failed'); }, store, { now: () => t }).get('/v1/park', { cacheKey: 'park' });
    expect(r).toEqual({ data: { lat: 41, lon: 29 }, fetchedAt: 5000, offline: true });
  });

  it('çevrimdışı ve önbellek yok: offline hatası', async () => {
    const c = client(async () => { throw new TypeError('Load failed'); });
    await expect(c.get('/v1/park', { cacheKey: 'park' })).rejects.toMatchObject({ kind: 'offline' });
  });

  it('5xx önbelleğe düşer, 4xx düşmez', async () => {
    const store = new MemoryStringStore();
    await client(async () => json(200, { trips: [] }), store).get('/v1/trips', { cacheKey: 'trips.real' });
    const r = await client(async () => json(503, { error: 'down', message: 'bakımda' }), store).get('/v1/trips', { cacheKey: 'trips.real' });
    expect(r.offline).toBe(true);
    await expect(client(async () => json(400, { error: 'invalid', message: 'origin hatalı' }), store).get('/v1/trips', { cacheKey: 'trips.real' }))
      .rejects.toMatchObject({ kind: 'http', message: 'origin hatalı' });
  });

  it('eşleşmemiş istemci istek atmaz', async () => {
    const f = vi.fn<FetchFn>();
    const c = new ApiClient({ baseUrl: '', token: '', store: new MemoryStringStore(), fetch: f });
    await expect(c.get('/v1/me')).rejects.toMatchObject({ kind: 'unpaired' });
    expect(f).not.toHaveBeenCalled();
  });

  it('POST park: JSON gövde, 204', async () => {
    let body = '';
    const c = client(async (_u, init) => { body = String(init.body); expect(init.method).toBe('POST'); return new Response(null, { status: 204 }); });
    await new ApiBackend(c).postPark({ lat: 41.1, lon: 29.2, accuracyM: 8, at: 1, source: 'phone' });
    expect(JSON.parse(body)).toEqual({ lat: 41.1, lon: 29.2, accuracyM: 8, at: 1, source: 'phone' });
  });

  it('adres normalleştirme', () => {
    expect(normalizeBaseUrl(' kabin.tail.ts.net:8787/ ')).toBe('https://kabin.tail.ts.net:8787');
    expect(normalizeBaseUrl('http://192.168.1.5:8787//')).toBe('http://192.168.1.5:8787');
  });
});
