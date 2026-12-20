import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auth, jsonInit, startServer, type TestServer } from './helpers';

let s: TestServer;
beforeEach(async () => { s = await startServer(); });
afterEach(async () => { await s.close(); });

describe('sunucu: CORS', () => {
  it('izinli kökene başlıklar döner, ön uçuş (OPTIONS) 204', async () => {
    const origin = 'https://appassets.androidplatform.net';
    const pre = await fetch(`${s.base}/v1/assistant`, {
      method: 'OPTIONS',
      headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type' },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe(origin);
    expect(pre.headers.get('access-control-allow-headers')).toContain('authorization');
    const res = await fetch(`${s.base}/v1/health`, { headers: { origin: 'http://localhost:5180' } });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5180');
    expect(res.headers.get('vary')).toContain('Origin');
  });

  it('izinsiz köken 403 alır ve CORS başlığı almaz', async () => {
    for (const method of ['OPTIONS', 'GET']) {
      const res = await fetch(`${s.base}/v1/health`, { method, headers: { origin: 'https://kotu.example' } });
      expect(res.status).toBe(403);
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  it('sunucunun kendi kökeni (PWA) ve kökensiz istekler kabul edilir', async () => {
    const own = await fetch(`${s.base}/v1/health`, { headers: { origin: s.base } });
    expect(own.status).toBe(200);
    expect((await fetch(`${s.base}/v1/health`)).status).toBe(200);
  });

  it('KABIN_CORS_ORIGINS ayarı listeyi değiştirir', async () => {
    const t = await startServer({ env: { KABIN_CORS_ORIGINS: 'https://kabin.example/, https://iki.example' } });
    try {
      expect((await fetch(`${t.base}/v1/health`, { headers: { origin: 'https://kabin.example' } })).status).toBe(200);
      expect((await fetch(`${t.base}/v1/health`, { headers: { origin: 'http://localhost:5180' } })).status).toBe(403);
    } finally {
      await t.close();
    }
  });
});

describe('sunucu: gövde ve yönlendirme', () => {
  it('256 KB üstü gövde 413', async () => {
    const unit = s.token('headunit');
    const big = JSON.stringify({ trips: [], pad: 'x'.repeat(256 * 1024) });
    const res = await fetch(`${s.base}/v1/sync/trips`, jsonInit('POST', unit, big));
    expect(res.status).toBe(413);
    expect((await res.json() as { error: string }).error).toBe('too_large');
    // Sınırın hemen altı kabul edilir (bilinmeyen alan yok sayılır)
    const ok = JSON.stringify({ trips: [], pad: 'x'.repeat(200 * 1024) });
    expect((await fetch(`${s.base}/v1/sync/trips`, jsonInit('POST', unit, ok))).status).toBe(200);
  });

  it('JSON olmayan ya da boş gövde 400 invalid', async () => {
    const unit = s.token('headunit');
    for (const body of ['{bozuk', '', 'null']) {
      const res = await fetch(`${s.base}/v1/sync/trips`, jsonInit('POST', unit, body));
      expect(res.status).toBe(400);
      expect((await res.json() as { error: string }).error).toBe('invalid');
    }
  });

  it('bilinmeyen uç 404, yanlış yöntem 405, hata gövdesi ApiError biçiminde', async () => {
    const t = s.token('phone');
    const nf = await fetch(`${s.base}/v1/yok`, { headers: auth(t) });
    expect(nf.status).toBe(404);
    expect(await nf.json()).toEqual({ error: 'not_found', message: expect.any(String) });
    const na = await fetch(`${s.base}/v1/health`, { method: 'DELETE' });
    expect(na.status).toBe(405);
  });

  it('API yanıtları önbelleğe alınmaz ve nosniff taşır', async () => {
    const res = await fetch(`${s.base}/v1/health`);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
