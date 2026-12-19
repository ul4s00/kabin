import type { AssistantContext, AssistantProvider, AssistantReply } from './types';

export interface ServerProviderOptions {
  /** ulas-server adresi (ör. Tailscale üzerinden https://ulas-server.tailnet.ts.net) */
  baseUrl: () => string | null;
  /** Cihaza özel jeton. API anahtarı DEĞİL; AI anahtarları yalnızca sunucuda durur. */
  deviceToken: () => string | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Sunucudaki AI ağ geçidine soru gönderir. Sunucu hangi modeli kullanacağını
 * (Claude, yerel model…) kendisi seçer; istemci yalnızca soruyu ve özet
 * araç bağlamını yollar. Sözleşme: docs/MIMARI.md → "Sunucu API".
 */
export class ServerProvider implements AssistantProvider {
  readonly id = 'server';
  constructor(private readonly opts: ServerProviderOptions) {}

  async respond(utterance: string, ctx: AssistantContext): Promise<AssistantReply | null> {
    const base = this.opts.baseUrl();
    const token = this.opts.deviceToken();
    if (!base || !token || !ctx.online()) return null;

    const s = ctx.latest();
    const body = {
      utterance,
      driving: ctx.driving(),
      vehicle: s ? { origin: s.origin, speedKmh: s.speedKmh, coolantC: s.coolantC, batteryV: s.batteryV } : null,
      memory: ctx.memory.all(),
    };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.opts.timeoutMs ?? 8000);
    try {
      const res = await (this.opts.fetchImpl ?? fetch)(`${base.replace(/\/$/, '')}/v1/assistant`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { text?: unknown };
      if (typeof data.text !== 'string') return null;
      // Sunucudan gelen eylemler şimdilik uygulanmaz (güvenlik: önce izin listesi tasarlanacak)
      return { text: data.text, actions: [], provider: this.id, intent: 'llm' };
    } finally {
      clearTimeout(timer);
    }
  }
}
