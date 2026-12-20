import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auth, jsonInit, NOW, startServer, type TestServer } from './helpers';
import { maintenanceBody, snapshot } from './fixtures';

let s: TestServer;
let unit: string;
let phone: string;
beforeEach(async () => {
  s = await startServer();
  unit = s.token('headunit');
  phone = s.token('phone');
});
afterEach(async () => { await s.close(); });

const get = (path: string, token: string) => fetch(`${s.base}${path}`, { headers: auth(token) });

describe('sunucu: anlık durum', () => {
  it('gönderilen anlık durum aynı kaynakla okunur; bilinmeyen alanlar atılır', async () => {
    const res = await fetch(`${s.base}/v1/snapshot`, jsonInit('POST', unit, { ...snapshot('real'), hacker: 1 }));
    expect(res.status).toBe(204);
    const got = await get('/v1/snapshot?origin=real', phone);
    expect(got.status).toBe(200);
    const body = await got.json() as Record<string, unknown>;
    expect(body).toEqual(snapshot('real'));
    expect(body).not.toHaveProperty('hacker');
  });

  it('gerçek ve simülasyon asla karışmaz', async () => {
    await fetch(`${s.base}/v1/snapshot`, jsonInit('POST', unit, snapshot('sim', { speedKmh: 130 })));
    expect((await get('/v1/snapshot?origin=real', phone)).status).toBe(404);
    await fetch(`${s.base}/v1/snapshot`, jsonInit('POST', unit, snapshot('real', { speedKmh: 40 })));
    const sim = await (await get('/v1/snapshot?origin=sim', phone)).json() as { speedKmh: number; origin: string };
    const real = await (await get('/v1/snapshot?origin=real', phone)).json() as { speedKmh: number; origin: string };
    expect(sim).toMatchObject({ origin: 'sim', speedKmh: 130 });
    expect(real).toMatchObject({ origin: 'real', speedKmh: 40 });
  });

  it('origin sorgusu zorunlu ve yalnızca real/sim', async () => {
    for (const q of ['', '?origin=', '?origin=both', '?origin=REAL']) {
      const res = await get(`/v1/snapshot${q}`, phone);
      expect(res.status).toBe(400);
      expect((await res.json() as { error: string }).error).toBe('invalid');
    }
  });

  it('geç gelen eski örnek yenisinin üzerine yazmaz', async () => {
    await fetch(`${s.base}/v1/snapshot`, jsonInit('POST', unit, snapshot('real', { at: NOW, speedKmh: 60 })));
    await fetch(`${s.base}/v1/snapshot`, jsonInit('POST', unit, snapshot('real', { at: NOW - 30_000, speedKmh: 10 })));
    const body = await (await get('/v1/snapshot?origin=real', phone)).json() as { speedKmh: number };
    expect(body.speedKmh).toBe(60);
  });

  it('eksik ya da yanlış tipte alan 400 invalid (alan yolu mesajda)', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ ...snapshot('real'), origin: 'mixed' }, 'origin'],
      [{ ...snapshot('real'), speedKmh: '52' }, 'speedKmh'],
      [{ ...snapshot('real'), rpm: undefined }, 'rpm'],
      [{ ...snapshot('real'), connected: 1 }, 'connected'],
      [{ ...snapshot('real'), alerts: [{ id: 'x', kind: 'panic', text: 'y' }] }, 'alerts[0].kind'],
      [{ ...snapshot('real'), trip: { startedAt: NOW } }, 'trip.distanceKm'],
      [{ ...snapshot('real'), rpm: 1e15 }, 'rpm'],
    ];
    for (const [body, field] of cases) {
      const res = await fetch(`${s.base}/v1/snapshot`, jsonInit('POST', unit, body));
      expect(res.status).toBe(400);
      const err = await res.json() as { error: string; message: string };
      expect(err.error).toBe('invalid');
      expect(err.message).toContain(field);
    }
    const arr = await fetch(`${s.base}/v1/snapshot`, jsonInit('POST', unit, [1, 2]));
    expect(arr.status).toBe(400);
  });
});

describe('sunucu: bakım', () => {
  it('PUT tamamını değiştirir, updatedAt sunucu koyar, kaynaklar ayrı', async () => {
    const put = await fetch(`${s.base}/v1/maintenance`, jsonInit('PUT', unit, { ...maintenanceBody('real', 125000), updatedAt: 1 }));
    expect(put.status).toBe(204);
    expect((await get('/v1/maintenance?origin=sim', phone)).status).toBe(404);
    const got = await (await get('/v1/maintenance?origin=real', phone)).json() as Record<string, unknown>;
    expect(got).toMatchObject({ origin: 'real', odometerKm: 125000 });
    expect(got.updatedAt).not.toBe(1);
    expect(got.items).toEqual((maintenanceBody('real', 0).items));

    await fetch(`${s.base}/v1/maintenance`, jsonInit('PUT', unit, { origin: 'real', odometerKm: null, items: [] }));
    const after = await (await get('/v1/maintenance?origin=real', phone)).json() as { items: unknown[] };
    expect(after.items).toEqual([]);
  });

  it('bozuk tarih ve eksik alan 400', async () => {
    const body = maintenanceBody('sim', 1000);
    const items = body.items as Record<string, unknown>[];
    items[0].lastDate = '01.03.2026';
    expect((await fetch(`${s.base}/v1/maintenance`, jsonInit('PUT', unit, body))).status).toBe(400);
    expect((await fetch(`${s.base}/v1/maintenance`, jsonInit('PUT', unit, { origin: 'sim', items: [] }))).status).toBe(400);
  });

  it('telefon bakım yazamaz', async () => {
    const res = await fetch(`${s.base}/v1/maintenance`, jsonInit('PUT', phone, maintenanceBody('real', 1)));
    expect(res.status).toBe(403);
  });
});
