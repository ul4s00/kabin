import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashToken } from '../../server/src/auth';
import { auth, startServer, type TestServer } from './helpers';

let s: TestServer;
beforeEach(async () => { s = await startServer(); });
afterEach(async () => { await s.close(); });

describe('sunucu: kimlik', () => {
  it('/v1/health kimliksiz çalışır', async () => {
    const res = await fetch(`${s.base}/v1/health`);
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.apiVersion).toBe(1);
    expect(typeof body.time).toBe('string');
  });

  it('jeton yoksa, yanlışsa ya da biçimi bozuksa 401', async () => {
    for (const headers of [{}, auth('kbn_yanlis'), auth('baska-bicim'), { authorization: 'Basic abc' }]) {
      const res = await fetch(`${s.base}/v1/me`, { headers });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'unauthorized', message: expect.any(String) });
    }
  });

  it('geçerli jetonla /v1/me cihazı döndürür ve son kullanım zamanı yazılır', async () => {
    const token = s.token('phone', 'iPhone');
    const res = await fetch(`${s.base}/v1/me`, { headers: auth(token) });
    expect(res.status).toBe(200);
    const me = await res.json() as Record<string, unknown>;
    expect(me).toMatchObject({ name: 'iPhone', kind: 'phone' });
    expect(Object.keys(me).sort()).toEqual(['createdAt', 'id', 'kind', 'name']);
    const [d] = s.deps.tokens.list();
    expect(d.lastUsedAt).not.toBeNull();
  });

  it('iptal edilen jeton 401 alır', async () => {
    const { device, token } = s.deps.tokens.create('Eski telefon', 'phone');
    expect((await fetch(`${s.base}/v1/me`, { headers: auth(token) })).status).toBe(200);
    expect(s.deps.tokens.revoke(device.id)).toBe(true);
    expect(s.deps.tokens.revoke(device.id)).toBe(false);
    expect((await fetch(`${s.base}/v1/me`, { headers: auth(token) })).status).toBe(401);
  });

  it('veritabanında jetonun kendisi değil yalnızca SHA-256 özeti durur', () => {
    const token = s.token('headunit');
    const rows = s.deps.db.prepare('SELECT * FROM devices').all();
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(token);
    expect(dump).toContain(hashToken(token));
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('cihaz türü uca uymuyorsa 403 (telefon anlık durum gönderemez)', async () => {
    const res = await fetch(`${s.base}/v1/snapshot`, {
      method: 'POST', headers: auth(s.token('phone'), { 'content-type': 'application/json' }), body: '{}',
    });
    expect(res.status).toBe(403);
    expect((await res.json() as { error: string }).error).toBe('forbidden');
  });

  it('günlükte jeton görünmez', async () => {
    const token = s.token('headunit');
    await fetch(`${s.base}/v1/me`, { headers: auth(token) });
    expect(s.logs.join('\n')).not.toContain(token);
    expect(s.logs.some((l) => l.includes('GET /v1/me 200'))).toBe(true);
  });
});
