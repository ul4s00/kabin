import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/core/store/kv';
import type { RelayMessage } from '../src/shared/api';
import { RELAY, RelayPoller } from '../src/sync/RelayPoller';
import { ServerClient } from '../src/sync/ServerClient';
import { fakeFetch, type Reply } from './helpers/fakeFetch';

const T = 1_766_000_000_000;
const msg = (id: number, text: string, createdAt = T - 1000): RelayMessage => ({ id, text, question: null, from: 'iPhone', createdAt, expiresAt: createdAt + 120_000 });

function setup(replies: Reply[] | ((r: { url: string }) => Reply), opts: { url?: string; token?: string } = {}) {
  const f = fakeFetch(replies);
  const clock = { t: T, online: true, active: true };
  const kv = new MemoryStore();
  const client = new ServerClient({ baseUrl: () => opts.url ?? 'https://kabin.test', token: () => opts.token ?? 'unit-token', fetchImpl: f.impl });
  const poller = new RelayPoller({ client, kv, now: () => clock.t, online: () => clock.online, active: () => clock.active });
  const got: RelayMessage[] = [];
  poller.messages.on((m) => got.push(m));
  return { f, clock, kv, poller, got };
}

describe('kafa ünitesi: seslendirme kuyruğu yoklayıcı', () => {
  it('imleçle alır, saklar, aynı imleçle devam eder; cihaz jetonu gider', async () => {
    const { f, poller, got, kv } = setup([
      { status: 200, body: { items: [msg(1, 'Motor normal.'), msg(2, 'Akü iyi.')], cursor: 2 } },
      { status: 200, body: { items: [], cursor: 2 } },
    ]);
    await poller.tick();
    expect(got.map((m) => m.text)).toEqual(['Motor normal.', 'Akü iyi.']);
    expect(kv.get('relay.cursor', 0)).toBe(2);
    await poller.tick();
    expect(f.requests.map((r) => r.url)).toEqual([
      'https://kabin.test/v1/assistant/relay?after=0', 'https://kabin.test/v1/assistant/relay?after=2',
    ]);
    expect(f.requests[0].headers.authorization).toBe('Bearer unit-token');
    expect(got).toHaveLength(2);
  });

  it('ayarsız, çevrimdışı ya da kontak kapalıyken istek atmaz', async () => {
    const off = setup([], { token: '' });
    await off.poller.tick();
    expect(off.f.requests).toHaveLength(0);
    const s = setup([]);
    s.clock.online = false;
    await s.poller.tick();
    s.clock.online = true;
    s.clock.active = false;
    await s.poller.tick();
    expect(s.f.requests).toHaveLength(0);
  });

  it('bayat ileti okunmaz ama imleç ilerler', async () => {
    const { poller, got, kv } = setup([{ status: 200, body: { items: [msg(5, 'Eski', T - RELAY.staleMs - 1)], cursor: 5 } }]);
    await poller.tick();
    expect(got).toHaveLength(0);
    expect(kv.get('relay.cursor', 0)).toBe(5);
  });

  it('hatada bekler; uç yoksa (eski sunucu) uzun bekler; reset beklemeyi kaldırır', async () => {
    const { f, poller, clock } = setup((r) => (r.url.includes('after') ? { status: 404, body: { error: 'not_found', message: 'yok' } } : { status: 204 }));
    await poller.tick();
    await poller.tick();
    expect(f.requests).toHaveLength(1);
    clock.t += RELAY.backoffMs + 1;
    await poller.tick();
    expect(f.requests).toHaveLength(1);
    clock.t += RELAY.missingBackoffMs;
    await poller.tick();
    expect(f.requests).toHaveLength(2);
    poller.reset();
    await poller.tick();
    expect(f.requests).toHaveLength(3);

    const net = setup(['network', { status: 200, body: { items: [], cursor: 0 } }]);
    await net.poller.tick();
    await net.poller.tick();
    expect(net.f.requests).toHaveLength(1);
    net.clock.t += RELAY.backoffMs + 1;
    await net.poller.tick();
    expect(net.f.requests).toHaveLength(2);
  });
});
