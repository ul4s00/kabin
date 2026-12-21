import type { DatabaseSync } from 'node:sqlite';
import { DRIVE_GUARD } from '../../../src/core/config.js';
import type { DataOrigin } from '../../../src/core/types.js';
import type { AssistantRequest, AssistantResponse } from '../../../src/shared/api.js';
import type { Device } from '../auth.js';
import { HttpError } from '../http.js';
import { errorSummary, type Logger } from '../log.js';
import { isEmptyContext, loadVehicleContext, type VehicleContext } from './context.js';
import type { ChatHistory } from './history.js';
import { buildPrompt } from './prompt.js';
import { AiError, type AiProvider } from './provider.js';
import type { RateLimiter } from './rateLimit.js';

/** Bu kadar yeni bir anlık durumda araç hareket ediyorsa soru telefondan gelse de "sürüşte" sayılır. */
const LIVE_SNAPSHOT_MS = 2 * 60_000;

export interface AssistantServiceDeps {
  provider: AiProvider | null;
  limiter: RateLimiter;
  timeoutMs: number;
  log: Logger;
  db: DatabaseSync;
  history: ChatHistory;
  now: () => number;
}

/**
 * /v1/assistant iş mantığı: yapılandırma denetimi, istek sınırı, araç
 * bağlamı ve sohbet belleği, zaman aşımı, hataların istemciye güvenli
 * biçimde çevrilmesi. İstemci (ServerProvider) 2xx dışındaki her yanıtta
 * çevrimdışı asistana döner.
 */
export class AssistantService {
  constructor(private readonly d: AssistantServiceDeps) {}

  get configured(): boolean {
    return this.d.provider !== null;
  }

  /** Telefondan gelen soruda sürüş bilgisini taze anlık durumdan çıkarır (güvenli taraf). */
  private driving(req: AssistantRequest, ctx: VehicleContext | null): boolean {
    if (req.driving) return true;
    const s = ctx?.snapshot;
    if (!s || s.speedKmh === null || this.d.now() - s.at > LIVE_SNAPSHOT_MS) return false;
    return s.speedKmh >= DRIVE_GUARD.enterKmh;
  }

  async answer(device: Device, req: AssistantRequest): Promise<AssistantResponse> {
    const { provider, history } = this.d;
    if (!provider) {
      throw new HttpError(503, 'ai_not_configured',
        'Sunucuda yapay zekâ yapılandırılmamış (API anahtarı yok). Çevrimdışı asistan kullanılabilir.');
    }
    const wait = this.d.limiter.take(device.id);
    if (wait > 0) {
      throw new HttpError(429, 'rate_limited', `Çok sık soru soruldu; ${wait} sn sonra tekrar dene.`,
        { 'retry-after': String(wait) });
    }
    if (req.newConversation) history.clear(device.id);

    const now = this.d.now();
    const origin: DataOrigin | null = req.origin ?? req.vehicle?.origin ?? null;
    const loaded = origin ? loadVehicleContext(this.d.db, origin, now) : null;
    const context = loaded && !isEmptyContext(loaded) ? loaded : null;
    const prompt = buildPrompt({
      request: req, driving: this.driving(req, context), channel: device.kind,
      context, history: history.messages(device.id, origin), now,
    });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.d.timeoutMs);
    try {
      const text = await provider.complete(prompt, ctrl.signal);
      history.add(device.id, origin, req.utterance.trim(), text);
      const res: AssistantResponse = { text, provider: provider.id };
      if (context) res.context = { origin: context.origin, snapshotAt: context.snapshot?.at ?? null };
      return res;
    } catch (err) {
      if (ctrl.signal.aborted) {
        this.d.log.error(`asistan: zaman aşımı (${this.d.timeoutMs} ms)`);
        throw new HttpError(504, 'ai_timeout', 'Yapay zekâ zamanında yanıt vermedi.');
      }
      this.d.log.error(`asistan: ${errorSummary(err)}`);
      if (err instanceof AiError && err.kind === 'rate_limited') {
        throw new HttpError(503, 'ai_busy', 'Yapay zekâ hizmeti şu an yoğun; biraz sonra tekrar dene.');
      }
      throw new HttpError(502, 'ai_error', 'Yapay zekâ hizmetinden yanıt alınamadı.');
    } finally {
      clearTimeout(timer);
    }
  }
}
