import type { AssistantRequest, AssistantResponse } from '../../../src/shared/api.js';
import { HttpError } from '../http.js';
import { errorSummary, type Logger } from '../log.js';
import { AiError, type AiProvider } from './provider.js';
import type { RateLimiter } from './rateLimit.js';

/**
 * /v1/assistant iş mantığı: yapılandırma denetimi, istek sınırı, zaman aşımı
 * ve hataların istemciye güvenli biçimde çevrilmesi. İstemci (ServerProvider)
 * 2xx dışındaki her yanıtta çevrimdışı asistana döner.
 */
export class AssistantService {
  constructor(
    private readonly provider: AiProvider | null,
    private readonly limiter: RateLimiter,
    private readonly timeoutMs: number,
    private readonly log: Logger,
  ) {}

  get configured(): boolean {
    return this.provider !== null;
  }

  async answer(deviceId: string, req: AssistantRequest): Promise<AssistantResponse> {
    if (!this.provider) {
      throw new HttpError(503, 'ai_not_configured',
        'Sunucuda yapay zekâ yapılandırılmamış (API anahtarı yok). Çevrimdışı asistan kullanılabilir.');
    }
    const wait = this.limiter.take(deviceId);
    if (wait > 0) {
      throw new HttpError(429, 'rate_limited', `Çok sık soru soruldu; ${wait} sn sonra tekrar dene.`,
        { 'retry-after': String(wait) });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const text = await this.provider.complete(req, ctrl.signal);
      return { text, provider: this.provider.id };
    } catch (err) {
      if (ctrl.signal.aborted) {
        this.log.error(`asistan: zaman aşımı (${this.timeoutMs} ms)`);
        throw new HttpError(504, 'ai_timeout', 'Yapay zekâ zamanında yanıt vermedi.');
      }
      this.log.error(`asistan: ${errorSummary(err)}`);
      if (err instanceof AiError && err.kind === 'rate_limited') {
        throw new HttpError(503, 'ai_busy', 'Yapay zekâ hizmeti şu an yoğun; biraz sonra tekrar dene.');
      }
      throw new HttpError(502, 'ai_error', 'Yapay zekâ hizmetinden yanıt alınamadı.');
    } finally {
      clearTimeout(timer);
    }
  }
}
