import { createHash } from 'node:crypto';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auth, rawGet, startServer, type TestServer } from './helpers';

let s: TestServer;
beforeEach(async () => {
  s = await startServer();
  const phone = join(s.dir, 'phone');
  writeFileSync(join(phone, 'index.html'), '<!doctype html><title>Kabin</title>');
  mkdirSync(join(phone, 'assets'));
  writeFileSync(join(phone, 'assets', 'app-abc123.js'), 'console.log(1)');
  writeFileSync(join(phone, 'manifest.webmanifest'), '{}');
  writeFileSync(join(phone, '.env'), 'GIZLI=1');
  writeFileSync(join(s.dir, 'secret.txt'), 'GIZLI-DOSYA');
  symlinkSync(join(s.dir, 'secret.txt'), join(phone, 'link.txt'));
});
afterEach(async () => { await s.close(); });

describe('sunucu: /app statik dosyalar', () => {
  it('doğru MIME türü ve önbellek ayarı', async () => {
    const html = await fetch(`${s.base}/app/`);
    expect(html.status).toBe(200);
    expect(html.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(html.headers.get('cache-control')).toBe('no-cache');
    expect(await html.text()).toContain('Kabin');
    const js = await fetch(`${s.base}/app/assets/app-abc123.js`);
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(js.headers.get('cache-control')).toContain('immutable');
    const man = await fetch(`${s.base}/app/manifest.webmanifest`);
    expect(man.headers.get('content-type')).toContain('application/manifest+json');
  });

  it('/app yönlendirilir, uzantısız yollar index.html’e düşer, eksik dosya 404', async () => {
    const r = await fetch(`${s.base}/app`, { redirect: 'manual' });
    expect(r.status).toBe(301);
    expect(r.headers.get('location')).toBe('/app/');
    const spa = await fetch(`${s.base}/app/yolculuk/12`);
    expect(spa.status).toBe(200);
    expect(await spa.text()).toContain('Kabin');
    expect((await fetch(`${s.base}/app/yok.js`)).status).toBe(404);
  });

  it('HEAD yalnızca başlık döner', async () => {
    const res = await fetch(`${s.base}/app/index.html`, { method: 'HEAD' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe(String('<!doctype html><title>Kabin</title>'.length));
  });

  it('yol kaçışı denemeleri kök dışına çıkamaz', async () => {
    const attempts = [
      '/app/../secret.txt',
      '/app/..%2fsecret.txt',
      '/app/%2e%2e/secret.txt',
      '/app/%2e%2e%2fsecret.txt',
      '/app/assets/..%2f..%2fsecret.txt',
      '/app/..%5csecret.txt',
      '/app/%00index.html',
      '/app/.env',
      '/app/link.txt',
      '/app/%E0%A4%A',
    ];
    for (const path of attempts) {
      const res = await rawGet(s.port, path);
      expect(res.body, path).not.toContain('GIZLI');
      expect([400, 404], path).toContain(res.status);
    }
  });
});

describe('sunucu: /v1/update/web', () => {
  it('sürüm yoksa 204; en yüksek sürümü sha256 ile döndürür ve dosyayı sunar', async () => {
    const unit = s.token('headunit');
    expect((await fetch(`${s.base}/v1/update/web`, { headers: auth(unit) })).status).toBe(204);

    const dir = join(s.dir, 'releases');
    mkdirSync(dir);
    writeFileSync(join(dir, 'kabin-web-0.9.0.zip'), 'eski');
    writeFileSync(join(dir, 'kabin-web-0.10.0.zip'), 'yeni-paket');
    writeFileSync(join(dir, 'notlar.txt'), 'x');
    const res = await fetch(`${s.base}/v1/update/web`, { headers: auth(unit) });
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body).toMatchObject({
      version: '0.10.0',
      url: '/v1/update/web/files/kabin-web-0.10.0.zip',
      sha256: createHash('sha256').update('yeni-paket').digest('hex'),
      sizeBytes: 'yeni-paket'.length,
    });
    expect(typeof body.publishedAt).toBe('string');

    const file = await fetch(`${s.base}${String(body.url)}`, { headers: auth(unit) });
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('application/zip');
    expect(await file.text()).toBe('yeni-paket');
  });

  it('dosya ucu jeton ister, yalnızca sürüm adlarını sunar; telefon erişemez', async () => {
    const unit = s.token('headunit');
    mkdirSync(join(s.dir, 'releases'));
    writeFileSync(join(s.dir, 'releases', 'kabin-web-1.0.0.zip'), 'z');
    expect((await fetch(`${s.base}/v1/update/web/files/kabin-web-1.0.0.zip`)).status).toBe(401);
    expect((await fetch(`${s.base}/v1/update/web`, { headers: auth(s.token('phone')) })).status).toBe(403);
    for (const path of ['/v1/update/web/files/..%2fdata%2fkabin.db', '/v1/update/web/files/notlar.txt']) {
      const res = await rawGet(s.port, path, auth(unit));
      expect(res.status, path).toBe(404);
    }
  });
});
