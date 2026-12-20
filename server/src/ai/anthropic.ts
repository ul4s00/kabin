import type { AssistantRequest } from '../../../src/shared/api.js';
import type { AiConfig } from '../config.js';
import { AiError, type AiProvider } from './provider.js';
import { buildUserMessage, SYSTEM_PROMPT } from './prompt.js';

/**
 * Anthropic Messages API sağlayıcısı (yerleşik fetch; ek paket yok).
 * İstek: POST {base}/v1/messages, `x-api-key` + `anthropic-version` başlıkları.
 * Anahtar yalnızca başlıkta durur; hata mesajlarına ve günlüğe yazılmaz.
 */
export const ANTHROPIC_VERSION = '2026-10-21';
/** Sesli asistan için gecikme önemli: düşük çaba yeterli. */
const EFFORT = 'low';
const MAX_REPLY_CHARS = 2000;
const REFUSAL_TEXT = 'Bu konuda yardımcı olamıyorum.';

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

interface ContentBlock { type: string; text?: unknown }
interface MessagesResponse { content?: unknown; stop_reason?: unknown }
interface ErrorResponse { error?: { type?: unknown } }

export class AnthropicProvider implements AiProvider {
  readonly id = 'anthropic';

  constructor(
    private readonly cfg: AiConfig & { apiKey: string },
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {}

  /** API'ye gönderilen gövde (testler biçimi doğrular). */
  buildBody(req: AssistantRequest): Record<string, unknown> {
    return {
      model: this.cfg.model,
      max_tokens: this.cfg.maxTokens,
      system: SYSTEM_PROMPT,
      output_config: { effort: EFFORT },
      messages: [{ role: 'user', content: buildUserMessage(req) }],
    };
  }

  async complete(req: AssistantRequest, signal: AbortSignal): Promise<string> {
    const res = await this.fetchImpl(`${this.cfg.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.cfg.apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
      },
      body: JSON.stringify(this.buildBody(req)),
      signal,
    });

    if (!res.ok) {
      let type = 'bilinmiyor';
      try {
        const err = (await res.json()) as ErrorResponse;
        if (typeof err.error?.type === 'string') type = err.error.type.slice(0, 60);
      } catch {
        // gövde JSON değil; yalnızca durum kodu yeterli
      }
      const kind = res.status === 429 || res.status === 529 ? 'rate_limited' : 'upstream';
      throw new AiError(kind, `Anthropic API ${res.status} (${type})`);
    }

    const data = (await res.json()) as MessagesResponse;
    if (data.stop_reason === 'refusal') return REFUSAL_TEXT;
    const blocks = Array.isArray(data.content) ? (data.content as ContentBlock[]) : [];
    const text = blocks
      .filter((b) => b.type === 'text' && typeof b.text === 'string')
      .map((b) => String(b.text))
      .join('')
      .trim();
    if (text === '') throw new AiError('empty', `Anthropic API boş yanıt (stop_reason: ${String(data.stop_reason)})`);
    return text.length > MAX_REPLY_CHARS ? `${text.slice(0, MAX_REPLY_CHARS - 1)}…` : text;
  }
}
