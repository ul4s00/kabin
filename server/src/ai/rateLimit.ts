/**
 * Cihaz başına kayan pencere istek sınırı (bellekte; sunucu yeniden
 * başlayınca sıfırlanır, tek kullanıcı için yeterli).
 */
const WINDOW_MS = 60_000;

export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly perMinute: number, private readonly now: () => number = Date.now) {}

  /** İzin varsa kaydeder ve 0 döner; yoksa yeniden denemeye kalan saniyeyi döner. */
  take(key: string): number {
    const t = this.now();
    const list = (this.hits.get(key) ?? []).filter((h) => t - h < WINDOW_MS);
    if (list.length >= this.perMinute) {
      this.hits.set(key, list);
      return Math.max(1, Math.ceil((list[0] + WINDOW_MS - t) / 1000));
    }
    list.push(t);
    this.hits.set(key, list);
    return 0;
  }
}
