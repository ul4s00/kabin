import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryStore } from '../src/core/store/kv';
import { TripComputer, type TripRecord } from '../src/core/trip/TripComputer';
import { emptySensors } from '../src/core/types';
import type { VehicleSnapshot, WebUpdate } from '../src/shared/api';
import { ServerClient } from '../src/sync/ServerClient';
import { SyncQueue } from '../src/sync/SyncQueue';
import { compareVersions, SYNC, SyncService } from '../src/sync/SyncService';
import { fakeFetch, type Recorded, type Reply } from './helpers/fakeFetch';

const trip = (id: number): TripRecord => ({ ...TripComputer.empty(id), id: `sim-${id}`, origin: 'sim', endedAt: id + 1, distanceKm: 3 });

function setup(route: (r: Recorded) => Reply = () => ({ status: 204 })) {
  const clock = { now: 1_000_000 };
  const state = {
    online: true, url: 'http://srv:8787', sampleAt: 1 as number | null, odometer: 1000,
    location: null as { lat: number; lon: number; accuracyM: number | null; at: number } | null,
  };
  const f = fakeFetch(route);
  const kv = new MemoryStore();
  const svc = new SyncService({
    client: new ServerClient({ baseUrl: () => state.url, token: () => 'jeton', fetchImpl: f.impl }),
    queue: new SyncQueue(kv),
    kv,
    now: () => clock.now,
    online: () => state.online,
    snapshot: async (): Promise<VehicleSnapshot | null> => state.sampleAt === null ? null : ({
      ...emptySensors(), at: state.sampleAt, origin: 'sim', connected: true, ignitionOn: true,
      odometerKm: state.odometer, alerts: [], dtcs: [], trip: null,
    }),
    maintenance: () => ({ origin: 'sim', odometerKm: state.odometer, items: [] }),
    lastLocation: () => state.location,
    appVersion: '0.1.0',
  });
  const paths = () => f.requests.map((r) => `${r.method} ${r.url.replace(state.url, '')}`);
  const count = (p: string) => paths().filter((x) => x === p).length;
  return { svc, clock, state, kv, requests: f.requests, paths, count };
}

describe('SyncService zamanlaması', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('anlık durum ~30 sn’de bir; yeni örnek yoksa gönderilmez', async () => {
    const t = setup();
    await t.svc.tick();
    expect(t.count('POST /v1/snapshot')).toBe(1);
    t.clock.now += 5_000; t.state.sampleAt = 2;
    await t.svc.tick();
    expect(t.count('POST /v1/snapshot')).toBe(1);
    t.clock.now += 25_000;
    await t.svc.tick();
    expect(t.count('POST /v1/snapshot')).toBe(2);
    t.clock.now += 30_000; // örnek değişmedi (kontak kapalı)
    await t.svc.tick();
    expect(t.count('POST /v1/snapshot')).toBe(2);
    expect(t.svc.status.state).toBe('idle');
    expect(t.svc.status.lastSyncAt).toBe(t.clock.now - 30_000);
  });

  it('uyarı değişince 30 sn beklemeden gönderir', async () => {
    const t = setup();
    await t.svc.tick();
    t.clock.now += 3_000;
    t.svc.notifyAlertsChanged();
    await t.svc.tick();
    expect(t.count('POST /v1/snapshot')).toBe(2);
  });

  it('yolculuk bitince gönderilir; ağ hatasında kuyrukta kalır ve beklemeden sonra yeniden denenir', async () => {
    let fail = true;
    const t = setup((r) => r.url.endsWith('/v1/sync/trips') ? (fail ? 'network' : { status: 200, body: { accepted: 1, duplicates: 0 } }) : { status: 204 });
    await t.svc.tick();
    t.svc.tripFinished(trip(1));
    await t.svc.tick();
    expect(t.count('POST /v1/sync/trips')).toBe(1);
    expect(t.svc.status).toMatchObject({ state: 'error', pending: 1, lastError: 'Sunucuya ulaşılamadı' });
    t.clock.now += 2_000; // bekleme (5 sn) dolmadı
    await t.svc.tick();
    expect(t.count('POST /v1/sync/trips')).toBe(1);
    fail = false;
    t.clock.now += 5_000;
    await t.svc.tick();
    expect(t.count('POST /v1/sync/trips')).toBe(2);
    expect(t.svc.status).toMatchObject({ state: 'idle', pending: 0, lastError: null });
  });

  it('aynı yolculuk iki kez gönderilmez; geçmiş toplu gönderilir', async () => {
    const t = setup((r) => r.url.endsWith('/v1/sync/trips') ? { status: 200, body: { accepted: 3, duplicates: 0 } } : { status: 204 });
    t.svc.backfill([trip(1), trip(2), trip(3)]);
    t.svc.tripFinished(trip(3));
    await t.svc.tick();
    const tripReqs = t.requests.filter((r) => r.url.endsWith('/v1/sync/trips'));
    expect(tripReqs).toHaveLength(1);
    expect((tripReqs[0].body as { trips: TripRecord[] }).trips.map((x) => x.id)).toEqual(['sim-1', 'sim-2', 'sim-3']);
  });

  it('bakım yalnızca değişince PUT edilir', async () => {
    const t = setup();
    await t.svc.tick();
    t.clock.now += 5_000; await t.svc.tick();
    expect(t.count('PUT /v1/maintenance')).toBe(1);
    t.state.odometer = 1012;
    t.clock.now += 5_000; await t.svc.tick();
    expect(t.count('PUT /v1/maintenance')).toBe(2);
    const last = t.requests.filter((r) => r.method === 'PUT').pop();
    expect(last?.body).toEqual({ origin: 'sim', odometerKm: 1012, items: [] });
  });

  it('kontak kapanınca konum varsa park konumu gönderilir (source headunit)', async () => {
    const t = setup();
    t.svc.ignitionOff();
    await t.svc.tick();
    expect(t.count('POST /v1/park')).toBe(0);
    t.state.location = { lat: 41.02, lon: 29.01, accuracyM: 6, at: 123 };
    t.svc.ignitionOff();
    await t.svc.tick();
    const park = t.requests.find((r) => r.url.endsWith('/v1/park'));
    expect(park?.body).toEqual({ lat: 41.02, lon: 29.01, accuracyM: 6, at: 123, source: 'headunit' });
  });

  it('günde bir güncelleme denetimi; yeni sürüm bir kez bildirilir', async () => {
    let version = '0.2.0';
    const t = setup((r) => r.url.endsWith('/v1/update/web')
      ? { status: 200, body: { version, url: 'u', sha256: 's', sizeBytes: 1, publishedAt: '' } satisfies WebUpdate } : { status: 204 });
    const seen: string[] = [];
    t.svc.updates.on((u) => seen.push(u.version));
    await t.svc.tick();
    t.clock.now += 60_000; await t.svc.tick();
    expect(t.count('GET /v1/update/web')).toBe(1);
    t.clock.now += SYNC.updateEveryMs; await t.svc.tick();
    expect(t.count('GET /v1/update/web')).toBe(2);
    expect(seen).toEqual(['0.2.0']);
    version = '0.0.9';
    t.clock.now += SYNC.updateEveryMs; await t.svc.tick();
    expect(seen).toEqual(['0.2.0']);
  });

  it('çevrimdışıyken ve ayarsızken istek atılmaz', async () => {
    const t = setup();
    t.state.online = false;
    t.svc.tripFinished(trip(1));
    await t.svc.tick();
    expect(t.svc.status.state).toBe('offline');
    t.state.online = true; t.state.url = '';
    await t.svc.tick();
    expect(t.svc.status.state).toBe('off');
    expect(t.requests).toHaveLength(0);
    expect(t.svc.status.pending).toBe(1);
  });

  it('401: jeton geçersiz durumu, kayıt kuyrukta kalır', async () => {
    const t = setup(() => ({ status: 401, body: { error: 'unauthorized', message: 'iptal' } }));
    t.svc.tripFinished(trip(1));
    await t.svc.tick();
    // Yolculuk + bakım kaydı kuyrukta bekler
    expect(t.svc.status).toMatchObject({ state: 'unauthorized', pending: 2, lastError: 'Cihaz jetonu geçersiz (401)' });
    await expect(t.svc.testConnection()).rejects.toMatchObject({ kind: 'unauthorized' });
  });

  it('400: kalıcı hata kaydı düşürür, diğer işler sürer', async () => {
    const t = setup((r) => r.url.endsWith('/v1/park') ? { status: 400, body: { error: 'invalid', message: 'lat' } } : { status: 204 });
    t.state.location = { lat: 1, lon: 1, accuracyM: null, at: 1 };
    t.svc.ignitionOff();
    await t.svc.tick();
    expect(t.svc.status).toMatchObject({ state: 'error', pending: 0 });
    expect(t.count('GET /v1/update/web')).toBe(1);
  });

  it('start(): gerçek zamanlayıcıyla 5 sn’de bir tur, 30 sn’de bir anlık durum', async () => {
    vi.useFakeTimers();
    const t = setup();
    const svc = t.svc;
    // Saat sahte zamanlayıcıyla birlikte ilerlesin; her turda yeni örnek olsun
    t.clock.now = Date.now();
    const sync = () => { t.clock.now = Date.now(); t.state.sampleAt = t.clock.now; };
    const timer = setInterval(sync, 1000);
    svc.start();
    await vi.advanceTimersByTimeAsync(65_000);
    svc.stop();
    clearInterval(timer);
    expect(t.count('POST /v1/snapshot')).toBe(3); // 0, 30, 60 sn
  });
});

describe('sürüm karşılaştırma', () => {
  it('sayısal karşılaştırır', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.1.0', '0.2.0')).toBeLessThan(0);
  });
});
