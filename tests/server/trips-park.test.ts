import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auth, jsonInit, NOW, startServer, type TestServer } from './helpers';
import { trip } from './fixtures';

let s: TestServer;
let unit: string;
let phone: string;
beforeEach(async () => {
  s = await startServer();
  unit = s.token('headunit');
  phone = s.token('phone');
});
afterEach(async () => { await s.close(); });

const sync = (trips: unknown[]) => fetch(`${s.base}/v1/sync/trips`, jsonInit('POST', unit, { trips }));
const list = async (q: string) => (await (await fetch(`${s.base}/v1/trips${q}`, { headers: auth(phone) })).json()) as { trips: { id: string; origin: string }[] };

describe('sunucu: yolculuk eşitleme', () => {
  it('id ile idempotent: aynı kayıt ikinci kez gelince yinelenen sayılır', async () => {
    const a = trip('t1', 'real', NOW - 3_600_000);
    const b = trip('t2', 'real', NOW - 1_800_000);
    const first = await sync([a, b]);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ accepted: 2, duplicates: 0 });
    const again = await sync([a, b, trip('t3', 'real', NOW)]);
    expect(await again.json()).toEqual({ accepted: 1, duplicates: 2 });
    // Aynı id değişik içerikle gelirse ilk kayıt korunur
    await sync([{ ...a, distanceKm: 999 }]);
    const got = await list('?origin=real');
    expect(got.trips.map((t) => t.id)).toEqual(['t3', 't2', 't1']);
    expect(got.trips[2]).toEqual(a);
  });

  it('listeleme kaynakları karıştırmaz; limit ve before çalışır', async () => {
    await sync([trip('r1', 'real', NOW - 3000), trip('s1', 'sim', NOW - 2000), trip('r2', 'real', NOW - 1000)]);
    expect((await list('?origin=real')).trips.map((t) => t.id)).toEqual(['r2', 'r1']);
    expect((await list('?origin=sim')).trips.map((t) => t.id)).toEqual(['s1']);
    expect((await list('?origin=real&limit=1')).trips.map((t) => t.id)).toEqual(['r2']);
    expect((await list(`?origin=real&before=${NOW - 1000}`)).trips.map((t) => t.id)).toEqual(['r1']);
  });

  it('doğrulama: bozuk kayıt tüm isteği reddeder, hiçbir şey yazılmaz', async () => {
    const res = await sync([trip('ok', 'real', NOW), { ...trip('bad', 'real', NOW), fuelMethod: 'tahmin' }]);
    expect(res.status).toBe(400);
    expect((await res.json() as { message: string }).message).toContain('trips[1].fuelMethod');
    expect((await list('?origin=real')).trips).toEqual([]);
    expect((await fetch(`${s.base}/v1/sync/trips`, jsonInit('POST', unit, { trips: 'x' }))).status).toBe(400);
    expect((await fetch(`${s.base}/v1/trips?origin=real&limit=0`, { headers: auth(phone) })).status).toBe(400);
    expect((await fetch(`${s.base}/v1/trips`, { headers: auth(phone) })).status).toBe(400);
  });
});

describe('sunucu: park konumu', () => {
  it('kestirme yalın gövdeyle konum gönderir; en son konum ve geçmiş okunur', async () => {
    const later = Date.now() + 3_600_000;
    const shortcut = s.token('shortcut');
    expect((await fetch(`${s.base}/v1/park`, { headers: auth(phone) })).status).toBe(404);
    const r1 = await fetch(`${s.base}/v1/park`, jsonInit('POST', shortcut, { lat: 41.0, lon: 29.0 }));
    expect(r1.status).toBe(204);
    const r2 = await fetch(`${s.base}/v1/park`, jsonInit('POST', unit, {
      lat: 41.5, lon: 29.5, accuracyM: 8, at: later, source: 'headunit', note: 'Otopark B2',
    }));
    expect(r2.status).toBe(204);
    const latest = await (await fetch(`${s.base}/v1/park`, { headers: auth(phone) })).json() as Record<string, unknown>;
    expect(latest).toEqual({ lat: 41.5, lon: 29.5, accuracyM: 8, at: later, source: 'headunit', note: 'Otopark B2' });
    const hist = await (await fetch(`${s.base}/v1/park/history?limit=5`, { headers: auth(phone) })).json() as { items: Record<string, unknown>[] };
    expect(hist.items).toHaveLength(2);
    expect(hist.items[1]).toMatchObject({ lat: 41, lon: 29, accuracyM: null, source: 'shortcut' });
    expect(typeof hist.items[1].at).toBe('number');
  });

  it('aralık dışı enlem/boylam ve bilinmeyen kaynak 400', async () => {
    for (const body of [{ lat: 91, lon: 0 }, { lat: 0, lon: -181 }, { lat: '41', lon: 29 }, { lat: 1, lon: 1, source: 'uydu' }]) {
      const res = await fetch(`${s.base}/v1/park`, jsonInit('POST', phone, body));
      expect(res.status).toBe(400);
    }
  });
});
