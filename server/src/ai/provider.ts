/**
 * AI sağlayıcısı arayüzü. Sunucu modeli/sağlayıcıyı kendisi seçer; istemci
 * yalnızca soruyu ve özet bağlamı yollar. İstem (sistem metni + sohbet)
 * `prompt.ts`'te kurulur; sağlayıcı yalnızca onu modele iletir. Yeni
 * sağlayıcı (ör. yerel model) bu arayüzü uygular.
 */
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiPrompt {
  /** Sabit sistem istemi (her istekte aynı bayt dizisi) */
  system: string;
  /** Önceki turlar + son kullanıcı mesajı; ilk ve son mesaj her zaman 'user' */
  messages: ChatMessage[];
}

export interface AiProvider {
  /** Yanıttaki `provider` alanına yazılır (ör. 'anthropic'). */
  readonly id: string;
  complete(prompt: AiPrompt, signal: AbortSignal): Promise<string>;
}

export type AiErrorKind = 'upstream' | 'rate_limited' | 'empty';

/** Sağlayıcı hatası. Mesajı güvenlidir: anahtar ya da istek içeriği taşımaz. */
export class AiError extends Error {
  constructor(readonly kind: AiErrorKind, message: string) {
    super(message);
  }
}
