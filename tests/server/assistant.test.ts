import { afterEach, describe, expect, it } from 'vitest';
import { AnthropicProvider, ANTHROPIC_VERSION } from '../../server/src/ai/anthropic';
import { SYSTEM_PROMPT } from '../../server/src/ai/prompt';
import { loadConfig } from '../../server/src/config';
import type { AssistantRequest } from '../../src/shared/api';
import { jsonInit, startServer, type TestServer } from './helpers';

const KEY = 'sk-ant-test-COK-GIZLI-ANAHTAR';
const ask: AssistantRequest = {
  utterance: 'Motor sıcaklığı normal mi?',
  driving: true,
  vehicle: { origin: 'sim', speedKmh: 72, coolantC: 104, batteryV: 13.9 },
  memory: { 'ev': 'Kadıköy' },
};

interface Captured { url: string; init: RequestInit }

function fakeFetch(reply: () => Response | Promise<Response>, calls: Captured[]) {
  return async (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    return reply();
  };
}

const okReply = (text: string) => () => new Response(JSON.stringify({
  id: 'msg_1', type: 'message', role: 'assistant', stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }],
}), { status: 200, headers: { 'content-type': 'application/json' } });

let s: TestServer | null = null;
afterEach(async () => { await s?.close(); s = null; });

async function withProvider(reply: () => Response | Promise<Response>, env: Record<string, string> = {}) {
  const calls: Captured[] = [];
  const cfg = loadConfig({ ANTHROPIC_API_KEY: KEY, ...env });
  const provider = new AnthropicProvider({ ...cfg.ai, apiKey: KEY }, fakeFetch(reply, calls));
  s = await startServer({ env: { ANTHROPIC_API_KEY: KEY, ...env }, provider });
  return { calls, server: s };
}

describe('sunucu: /v1/assistant', () => {
  it('anahtar yoksa dürüst "yapılandırılmamış" yanıtı (503)', async () => {
    s = await startServer();
    const res = await fetch(`${s.base}/v1/assistant`, jsonInit('POST', s.token('headunit'), ask));
    expect(res.status).toBe(503);
    const body = await res.json() as { error: string; message: string };
    expect(body.error).toBe('ai_not_configured');
    expect(body.message).toContain('yapılandırılmamış');
  });

  it('Anthropic Messages API isteği doğru biçimde gider ve metin döner', async () => {
    const { calls, server } = await withProvider(okReply('Biraz yüksek, güvenli yerde durup kontrol et.'));
    const res = await fetch(`${server.base}/v1/assistant`, jsonInit('POST', server.token('headunit'), ask));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: 'Biraz yüksek, güvenli yerde durup kontrol et.', provider: 'anthropic' });

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe(KEY);
    expect(headers['anthropic-version']).toBe(ANTHROPIC_VERSION);
    expect(headers['content-type']).toBe('application/json');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.max_tokens).toBe(1024);
    expect(body.system).toBe(SYSTEM_PROMPT);
    expect(body.output_config).toEqual({ effort: 'low' });
    // Güncel API'de reddedilen alanlar gönderilmez
    for (const k of ['temperature', 'top_p', 'top_k', 'thinking']) expect(body).not.toHaveProperty(k);
    const messages = body.messages as { role: string; content: string }[];
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe('user');
    expect(messages[0].content).toContain('Durum: SÜRÜŞTE');
    expect(messages[0].content).toContain('<arac kaynak="sim">');
    expect(messages[0].content).toContain('soğutma suyu: 104 °C');
    expect(messages[0].content).toContain('ev: Kadıköy');
    expect(messages[0].content).toContain('Soru: Motor sıcaklığı normal mi?');
    expect(SYSTEM_PROMPT).toContain('en fazla 2 kısa cümle');
    expect(SYSTEM_PROMPT).toContain('ECU');
  });

  it('KABIN_AI_MODEL ve KABIN_AI_MAX_TOKENS ayarları kullanılır', async () => {
    const { calls, server } = await withProvider(okReply('Tamam.'), { KABIN_AI_MODEL: 'claude-sonnet-5-5', KABIN_AI_MAX_TOKENS: '300' });
    await fetch(`${server.base}/v1/assistant`, jsonInit('POST', server.token('phone'), { ...ask, driving: false, vehicle: null, memory: {} }));
    const body = JSON.parse(String(calls[0].init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ model: 'claude-sonnet-5-5', max_tokens: 300 });
    const content = (body.messages as { content: string }[])[0].content;
    expect(content).toContain('park hâlinde');
    expect(content).not.toContain('<arac');
  });

  it('API hatasında anahtar yanıta ve günlüğe sızmaz (502)', async () => {
    const { server } = await withProvider(() => new Response(
      JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: `invalid x-api-key ${KEY}` } }),
      { status: 401 },
    ));
    const res = await fetch(`${server.base}/v1/assistant`, jsonInit('POST', server.token('headunit'), ask));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text)).toMatchObject({ error: 'ai_error' });
    const logs = server.logs.join('\n');
    expect(logs).toContain('401');
    expect(logs).toContain('authentication_error');
    expect(logs).not.toContain(KEY);
    expect(logs).not.toContain('Motor sıcaklığı');
  });

  it('ağ hatası da 502; sağlayıcı yoğunsa 503', async () => {
    const { server } = await withProvider(() => { throw new TypeError('fetch failed'); });
    const r1 = await fetch(`${server.base}/v1/assistant`, jsonInit('POST', server.token('headunit'), ask));
    expect(r1.status).toBe(502);
    await server.close();
    s = null;
    const busy = await withProvider(() => new Response('{}', { status: 529 }));
    const r2 = await fetch(`${busy.server.base}/v1/assistant`, jsonInit('POST', busy.server.token('headunit'), ask));
    expect(r2.status).toBe(503);
    expect((await r2.json() as { error: string }).error).toBe('ai_busy');
  });

  it('güvenlik reddi kısa bir metne dönüşür; boş yanıt 502', async () => {
    const { server } = await withProvider(() => new Response(JSON.stringify({ stop_reason: 'refusal', content: [] }), { status: 200 }));
    const res = await fetch(`${server.base}/v1/assistant`, jsonInit('POST', server.token('headunit'), ask));
    expect(await res.json()).toEqual({ text: 'Bu konuda yardımcı olamıyorum.', provider: 'anthropic' });
    await server.close();
    s = null;
    const empty = await withProvider(() => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [] }), { status: 200 }));
    expect((await fetch(`${empty.server.base}/v1/assistant`, jsonInit('POST', empty.server.token('headunit'), ask))).status).toBe(502);
  });

  it('zaman aşımında istek iptal edilir (504)', async () => {
    const calls: Captured[] = [];
    const cfg = loadConfig({ KABIN_AI_TIMEOUT_MS: '1000' });
    const provider = new AnthropicProvider({ ...cfg.ai, apiKey: KEY }, (url, init) => {
      calls.push({ url, init });
      return new Promise<Response>((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    });
    s = await startServer({ env: { KABIN_AI_TIMEOUT_MS: '1000' }, provider });
    const t0 = Date.now();
    const res = await fetch(`${s.base}/v1/assistant`, jsonInit('POST', s.token('headunit'), ask));
    expect(res.status).toBe(504);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(calls[0].init.signal?.aborted).toBe(true);
  });

  it('cihaz başına dakikalık istek sınırı (429 + Retry-After), diğer cihaz etkilenmez', async () => {
    const { server } = await withProvider(okReply('Tamam.'), { KABIN_AI_RATE_PER_MIN: '2' });
    const unit = server.token('headunit');
    const send = (t: string) => fetch(`${server.base}/v1/assistant`, jsonInit('POST', t, ask));
    expect((await send(unit)).status).toBe(200);
    expect((await send(unit)).status).toBe(200);
    const limited = await send(unit);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await send(server.token('phone'))).status).toBe(200);
  });

  it('doğrulama ve yetki: boş soru 400, kestirme jetonu 403', async () => {
    const { calls, server } = await withProvider(okReply('x'));
    const unit = server.token('headunit');
    for (const body of [{ ...ask, utterance: '   ' }, { ...ask, driving: 'evet' }, { ...ask, utterance: 'x'.repeat(1001) },
      { ...ask, vehicle: { origin: 'gerçek' } }, { ...ask, memory: { a: 5 } }]) {
      expect((await fetch(`${server.base}/v1/assistant`, jsonInit('POST', unit, body))).status).toBe(400);
    }
    expect((await fetch(`${server.base}/v1/assistant`, jsonInit('POST', server.token('shortcut'), ask))).status).toBe(403);
    expect(calls).toHaveLength(0);
  });
});
