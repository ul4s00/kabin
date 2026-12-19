import type { AssistantContext, AssistantProvider, AssistantReply } from './types';

/**
 * Asistan yönlendiricisi. Sağlayıcıları sırayla dener:
 *   1) OfflineProvider — araç verisi ve temel komutlar (internetsiz)
 *   2) ServerProvider  — sunucu üzerinden büyük dil modeli (internet varsa)
 * Hiçbiri yanıtlamazsa nazik bir geri dönüş verir.
 */
export class Assistant {
  constructor(private readonly providers: AssistantProvider[]) {}

  async ask(utterance: string, ctx: AssistantContext): Promise<AssistantReply> {
    for (const p of this.providers) {
      try {
        const reply = await p.respond(utterance, ctx);
        if (reply) return reply;
      } catch {
        // Bir sağlayıcının hatası diğerlerini engellemez (ör. sunucu erişilemez)
      }
    }
    return {
      text: ctx.online()
        ? 'Bunu anlayamadım. Başka türlü söyler misin?'
        : 'Bunu anlayamadım. Şu an çevrimdışıyım; araç verileri, navigasyon ve müzik komutları çalışıyor.',
      actions: [], provider: 'fallback', intent: 'unknown',
    };
  }
}
