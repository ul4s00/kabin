import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/core/store/kv';
import { TripComputer, type TripRecord } from '../src/core/trip/TripComputer';
import { ApiFailure, ServerClient } from '../src/sync/ServerClient';
import { backoffMs, OUTBOX, SyncQueue } from '../src/sync/SyncQueue';
import { fakeFetch, type Reply } from './helpers/fakeFetch';

const trip = (id: number, origin: 'real' | 'sim' = 'sim'): TripRecord =>
  ({ ...TripComputer.empty(id), id: `${origin}-${id}`, origin, endedAt: id + 1000, distanceKm: 5 });

function client(replies: Reply[], opts: { url?: string | null; token?: string | null; timeoutMs?: number } = {}) {
  const f = fakeFetch(replies);
  const c = new ServerClient({
    baseUrl: () => (opts.url === undefined ? 'http://ulas-server:8787/' : opts.url),
    token: () => (opts.token === undefined ? 'cihaz-jetonu' : opts.token),
    fetchImpl: f.impl, timeoutMs: opts.timeoutMs,
  });
  return { c, requests: f.requests };
}

describe('ServerClient', () => {
  it('Bearer jeton, JSON gövde ve doğru yol', async () => {
    const { c, requests } = client([{ status: 200, body: { accepted: 2, duplicates: 0 } }]);
    const r = await c.syncTrips({ trips: [trip(1), trip(2)] });
    expect(r.accepted).toBe(2);
    expect(requests[0].url).toBe('http://ulas-server:8787/v1/sync/trips');
    expect(requests[0].method).toBe('POST');
    expect(requests[0].headers.authorization).toBe('Bearer cihaz-jetonu');
    expect((requests[0].body as { trips: TripRecord[] }).trips).toHaveLength(2);
  });

  it('204 → null; /v1/health jetonsuz', async () => {
    const { c, requests } = client([{ status: 204 }, { status: 200, body: { ok: true, apiVersion: 1, serverVersion: '1', time: '' } }]);
    expect(await c.webUpdate()).toBeNull();
    await c.health();
    expect(requests[1].headers.authorization).toBeUndefined();
  });

  it('401 → unauthorized (yeniden denenir), 400 → invalid (denenmez), 503 → server', async () => {
    const { c } = client([
      { status: 401, body: { error: 'unauthorized', message: 'x' } },
      { status: 400, body: { error: 'invalid', message: 'origin eksik' } },
      { status: 503 },
    ]);
    const e1 = await c.me().catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(ApiFailure);
    expect((e1 as ApiFailure).kind).toBe('unauthorized');
    expect((e1 as ApiFailure).retryable).toBe(true);
    const e2 = (await c.postPark({ lat: 1, lon: 2, accuracyM: null, at: 0, source: 'headunit' }).catch((e: unknown) => e)) as ApiFailure;
    expect([e2.kind, e2.retryable, e2.message, e2.status]).toEqual(['invalid', false, 'origin eksik', 400]);
    const e3 = (await c.me().catch((e: unknown) => e)) as ApiFailure;
    expect([e3.kind, e3.retryable]).toEqual(['server', true]);
  });

  it('ağ hatası ve zaman aşımı', async () => {
    const { c } = client(['network', 'hang'], { timeoutMs: 20 });
    expect(((await c.me().catch((e: unknown) => e)) as ApiFailure).kind).toBe('network');
    expect(((await c.me().catch((e: unknown) => e)) as ApiFailure).kind).toBe('timeout');
  });

  it('adres ya da jeton yoksa istek atılmaz', async () => {
    const { c, requests } = client([], { token: null });
    expect(c.configured).toBe(false);
    expect(((await c.me().catch((e: unknown) => e)) as ApiFailure).kind).toBe('config');
    expect(requests).toHaveLength(0);
  });
});

describe('SyncQueue', () => {
  it('kalıcıdır: yeni örnek aynı KV’den kuyruğu geri yükler', () => {
    const kv = new MemoryStore();
    const q = new SyncQueue(kv);
    q.enqueue({ kind: 'trip', payload: trip(1) }, 100);
    q.enqueue({ kind: 'park', payload: { lat: 1, lon: 2, accuracyM: 5, at: 7, source: 'headunit' } }, 101);
    const q2 = new SyncQueue(kv);
    expect(q2.size).toBe(2);
    expect(q2.items().map((i) => i.key)).toEqual(['trip:sim-1', 'park:7']);
  });

  it('yolculuk id ile tekil; bakım kaynak başına tek kayıt (en yenisi)', () => {
    const q = new SyncQueue(new MemoryStore());
    expect(q.enqueue({ kind: 'trip', payload: trip(1) }, 0)).toBe(true);
    expect(q.enqueue({ kind: 'trip', payload: trip(1) }, 5)).toBe(false);
    q.enqueue({ kind: 'maintenance', payload: { origin: 'sim', odometerKm: 100, items: [] } }, 0);
    q.enqueue({ kind: 'maintenance', payload: { origin: 'sim', odometerKm: 120, items: [] } }, 1);
    q.enqueue({ kind: 'maintenance', payload: { origin: 'real', odometerKm: 5, items: [] } }, 1);
    expect(q.size).toBe(3);
    const sim = q.items().find((i) => i.key === 'maintenance:sim');
    expect(sim?.kind === 'maintenance' && sim.payload.odometerKm).toBe(120);
  });

  it('üstel bekleme: geçici hata sonrası zamanı gelmeden tekrar verilmez', () => {
    const q = new SyncQueue(new MemoryStore());
    q.enqueue({ kind: 'trip', payload: trip(1) }, 0);
    q.markFailed(['trip:sim-1'], 'ağ', true, 0);
    expect(q.due(OUTBOX.baseDelayMs - 1)).toHaveLength(0);
    expect(q.due(OUTBOX.baseDelayMs)).toHaveLength(1);
    q.markFailed(['trip:sim-1'], 'ağ', true, 10_000);
    expect(q.items()[0].nextAt).toBe(10_000 + 2 * OUTBOX.baseDelayMs);
    expect(q.items()[0].attempts).toBe(2);
    expect(backoffMs(1)).toBe(5_000);
    expect(backoffMs(4)).toBe(40_000);
    expect(backoffMs(30)).toBe(OUTBOX.maxDelayMs);
    q.retryNow(10_001);
    expect(q.due(10_001)).toHaveLength(1);
  });

  it('kalıcı hatada kayıt atılır; boyut sınırında en eski düşer', () => {
    const q = new SyncQueue(new MemoryStore(), 3);
    for (let i = 1; i <= 5; i++) q.enqueue({ kind: 'trip', payload: trip(i) }, i);
    expect(q.items().map((x) => x.key)).toEqual(['trip:sim-3', 'trip:sim-4', 'trip:sim-5']);
    expect(q.dropped).toBe(2);
    q.markFailed(['trip:sim-3'], '400', false, 10);
    expect(q.size).toBe(2);
    expect(q.dropped).toBe(3);
    q.markDone(['trip:sim-4']);
    expect(q.items().map((x) => x.key)).toEqual(['trip:sim-5']);
  });

  it('bozuk kayıtlı veri kuyruğu bozmaz', () => {
    const kv = new MemoryStore();
    kv.set(OUTBOX.storageKey, { not: 'array' });
    expect(new SyncQueue(kv).size).toBe(0);
    kv.set(OUTBOX.storageKey, [null, { key: 'trip:x', kind: 'trip', payload: trip(1), attempts: 0, nextAt: 0, createdAt: 0, lastError: null }]);
    expect(new SyncQueue(kv).size).toBe(1);
  });
});
