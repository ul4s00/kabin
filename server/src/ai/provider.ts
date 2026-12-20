import type { AssistantRequest } from '../../../src/shared/api.js';

/**
 * AI sağlayıcısı arayüzü. Sunucu modeli/sağlayıcıyı kendisi seçer; istemci
 * yalnızca soruyu ve özet bağlamı yollar. Yeni sağlayıcı (ör. yerel model)
 * bu arayüzü uygular.
 */
export interface AiProvider {
  /** Yanıttaki `provider` alanına yazılır (ör. 'anthropic'). */
  readonly id: string;
  complete(request: AssistantRequest, signal: AbortSignal): Promise<string>;
}

export type AiErrorKind = 'upstream' | 'rate_limited' | 'empty';

/** Sağlayıcı hatası. Mesajı güvenlidir: anahtar ya da istek içeriği taşımaz. */
export class AiError extends Error {
  constructor(readonly kind: AiErrorKind, message: string) {
    super(message);
  }
}
