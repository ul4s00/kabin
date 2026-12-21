import { Emitter } from '../core/events';
import type { KeyValueStore } from '../core/store/kv';
import type { RelayListResponse, RelayMessage } from '../shared/api';
import { ApiFailure, type ServerClient } from './ServerClient';

export const RELAY = {
  /** Kısa yoklama aralığı (kontak açık, çevrimiçi, sunucu ayarlı) */
  pollMs: 6_000,
  /** Hata sonrası bekleme; uç yoksa (eski sunucu, 404) daha uzun */
  backoffMs: 60_000,
  missingBackoffMs: 15 * 60_000,
  /** Ünite gecikip eski iletiye ulaşırsa okumaz (araç durumu değişmiş olabilir) */
  staleMs: 90_000,
} as const;

const CURSOR_KEY = 'relay.cursor';

export interface RelayPollerDeps {
  client: ServerClient;
  kv: KeyValueStore;
  now: () => number;
  online: () => boolean;
  /** Kontak açık mı (kapalıyken yoklanmaz) */
  active: () => boolean;
}

/**
 * iPhone'dan gelen "kafa ünitesinde seslendir" iletilerini alır
 * (GET /v1/assistant/relay?after=). İmleç kalıcıdır; aynı ileti iki kez
 * okunmaz. Okuma ve gösterme işi `messages` abonelerinindir (AssistantSheet).
 */
export class RelayPoller {
  readonly messages = new Emitter<RelayMessage>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nextAt = 0;
  private busy = false;

  constructor(private readonly d: RelayPollerDeps) {}

  get cursor(): number { return this.d.kv.get<number>(CURSOR_KEY, 0); }

  start(): void {
    if (this.timer) return;
    const loop = () => {
      this.timer = setTimeout(() => { void this.tick().finally(loop); }, RELAY.pollMs);
    };
    loop();
  }

  stop(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }

  /** Ayar değişince (sunucu adresi/jeton) beklemeyi bırak. */
  reset(): void { this.nextAt = 0; }

  /** Bir yoklama turu. Koşullar uygun değilse hiçbir şey yapmaz. */
  async tick(): Promise<void> {
    const { client, now } = this.d;
    if (this.busy || !client.configured || !this.d.online() || !this.d.active() || now() < this.nextAt) return;
    this.busy = true;
    try {
      const r = await client.request<RelayListResponse>('GET', `/v1/assistant/relay?after=${this.cursor}`);
      if (!r || !Array.isArray(r.items) || typeof r.cursor !== 'number') return;
      this.d.kv.set(CURSOR_KEY, r.cursor);
      const t = now();
      for (const m of r.items) {
        if (typeof m.text !== 'string' || !m.text.trim()) continue;
        if (t - m.createdAt > RELAY.staleMs) continue;
        this.messages.emit(m);
      }
    } catch (e) {
      const missing = e instanceof ApiFailure && (e.status === 404 || e.status === 403);
      this.nextAt = now() + (missing ? RELAY.missingBackoffMs : RELAY.backoffMs);
    } finally {
      this.busy = false;
    }
  }
}
