import { afterEach, describe, expect, it } from 'vitest';
import type { RelayAccepted, RelayListResponse, RelayStatus } from '../../src/shared/api';
import { auth, jsonInit, NOW, startServer, type TestServer } from './helpers';

let s: TestServer | null = null;
afterEach(async () => { await s?.close(); s = null; });

async function setup(env: Record<string, string> = {}) {
  const clock = { t: NOW };
  s = await startServer({ env, now: () => clock.t });
  const server = s;
  const unit = server.token('headunit');
  const phone = server.token('phone', 'iPhone 12');
  const send = async (body: unknown, token = phone) => {
    const res = await fetch(`${server.base}/v1/assistant/relay`, jsonInit('POST', token, body));
    return { status: res.status, body: await res.json() as RelayAccepted & { error?: string } };
  };
  const pull = async (after: number, token = unit) => {
    const res = await fetch(`${server.base}/v1/assistant/relay?after=${after}`, { headers: auth(token) });
    return { status: res.status, body: await res.json() as RelayListResponse };
  };
  const status = async (id: number | string, token = phone) => {
    const res = await fetch(`${server.base}/v1/assistant/relay/${id}`, { headers: auth(token) });
    return { status: res.status, body: await res.json() as RelayStatus };
  };
  return { clock, server, unit, phone, send, pull, status };
}

describe('sunucu: kafa ünitesinde seslendirme kuyruğu', () => {
  it('telefon kuyruğa koyar, ünite imleçle alır, telefon teslim durumunu görür (yapay zekâ anahtarı gerekmez)', async () => {
    const { clock, send, pull, status } = await setup();
    const a = await send({ text: 'Motor sıcaklığı normal.', question: 'Motor sıcak mı?', fazla: 1 });
    expect(a.status).toBe(202);
    expect(a.body).toEqual({ id: 1, expiresAt: NOW + 120_000 });
    expect((await status(1)).body).toEqual({ id: 1, deliveredAt: null, expiresAt: NOW + 120_000 });

    clock.t += 3000;
    const first = await pull(0);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      cursor: 1,
      items: [{ id: 1, text: 'Motor sıcaklığı normal.', question: 'Motor sıcak mı?', from: 'iPhone 12', createdAt: NOW, expiresAt: NOW + 120_000 }],
    });
    expect((await status(1)).body.deliveredAt).toBe(NOW + 3000);
    // Aynı imleçle tekrar okunmaz
    expect((await pull(1)).body).toEqual({ items: [], cursor: 1 });
    // İmleç ilerlemediyse (yanıt kaybolduysa) aynı ileti yeniden alınabilir
    expect((await pull(0)).body.items).toHaveLength(1);

    await send({ text: 'İkinci' });
    const second = await pull(1);
    expect(second.body.items.map((m) => m.text)).toEqual(['İkinci']);
    expect(second.body.items[0].question).toBeNull();
    expect(second.body.cursor).toBe(2);
  });

  it('süresi dolan ileti okunmaz ama imleç ilerler; veritabanı sıfırlanmışsa baştan okunur', async () => {
    const { clock, send, pull } = await setup({ KABIN_RELAY_TTL_S: '30' });
    await send({ text: 'Eski' });
    clock.t += 31_000;
    expect((await pull(0)).body).toEqual({ items: [], cursor: 1 });
    await send({ text: 'Yeni' });
    expect((await pull(500)).body.items.map((m) => m.text)).toEqual(['Yeni']);
  });

  it('yetki: yalnızca telefon gönderir, yalnızca ünite alır; durum yalnızca gönderene açık', async () => {
    const { server, unit, send, pull, status } = await setup();
    expect((await send({ text: 'x' }, unit)).status).toBe(403);
    expect((await send({ text: 'x' }, server.token('shortcut'))).status).toBe(403);
    const ok = await send({ text: 'Merhaba' });
    expect((await pull(0, server.token('phone'))).status).toBe(403);
    expect((await status(ok.body.id, unit)).status).toBe(403);
    expect((await status(ok.body.id, server.token('phone', 'başka telefon'))).status).toBe(404);
    expect((await status('abc')).status).toBe(400);
    expect((await status(999)).status).toBe(404);
    expect((await fetch(`${server.base}/v1/assistant/relay?after=0`)).status).toBe(401);
  });

  it('doğrulama ve sınır: boş/uzun metin 400, kötü imleç 400, dakikalık sınır 429', async () => {
    const { send, pull } = await setup({ KABIN_RELAY_PER_MIN: '2' });
    for (const body of [{}, { text: '   ' }, { text: 'x'.repeat(601) }, { text: 5 }, { text: 'a', question: 'q'.repeat(301) }]) {
      expect((await send(body)).status).toBe(400);
    }
    expect((await pull(-1)).status).toBe(400);
    expect((await send({ text: 'bir' })).status).toBe(202);
    expect((await send({ text: 'iki' })).status).toBe(202);
    const limited = await send({ text: 'üç' });
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('rate_limited');
  });
});
