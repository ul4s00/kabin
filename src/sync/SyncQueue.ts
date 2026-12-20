import type { KeyValueStore } from '../core/store/kv';
import type { TripRecord } from '../core/trip/TripComputer';
import type { MaintenanceState, ParkLocation } from '../shared/api';

export type MaintenancePayload = Omit<MaintenanceState, 'updatedAt'>;

export type OutboxPayload =
  | { kind: 'trip'; payload: TripRecord }
  | { kind: 'maintenance'; payload: MaintenancePayload }
  | { kind: 'park'; payload: ParkLocation };

export type OutboxItem = OutboxPayload & {
  /** Tekilleştirme anahtarı: trip:<id>, maintenance:<origin>, park:<at> */
  key: string;
  attempts: number;
  nextAt: number;
  createdAt: number;
  lastError: string | null;
};

export const OUTBOX = {
  storageKey: 'sync.outbox',
  maxItems: 300,
  baseDelayMs: 5_000,
  maxDelayMs: 15 * 60_000,
} as const;

export function outboxKey(p: OutboxPayload): string {
  switch (p.kind) {
    case 'trip': return `trip:${p.payload.id}`;
    case 'maintenance': return `maintenance:${p.payload.origin}`;
    case 'park': return `park:${p.payload.at}`;
  }
}

/** n. başarısız denemeden sonra bekleme: 5 sn, 10 sn, 20 sn … en fazla 15 dk. */
export function backoffMs(attempts: number, base: number = OUTBOX.baseDelayMs, max: number = OUTBOX.maxDelayMs): number {
  return Math.min(max, base * Math.pow(2, Math.max(0, attempts - 1)));
}

/**
 * Kalıcı giden kutusu (KV'de). Bağlantı yokken biriken kayıtlar kaybolmaz;
 * yeniden deneme üstel bekleme ile yapılır. Yolculuklar id ile tekildir
 * (aynı yolculuk iki kez kuyruğa girmez), bakım durumu kaynak başına tek
 * kayıttır (en yenisi geçerli). Boyut sınırlıdır; taşarsa en eski atılır.
 */
export class SyncQueue {
  private list: OutboxItem[];
  /** Kalıcı hata (400) ya da taşma nedeniyle atılan kayıt sayısı */
  dropped = 0;

  constructor(private readonly kv: KeyValueStore, private readonly maxItems: number = OUTBOX.maxItems) {
    const saved = kv.get<unknown>(OUTBOX.storageKey, []);
    this.list = Array.isArray(saved) ? (saved as OutboxItem[]).filter((i) => i && typeof i.key === 'string' && typeof i.kind === 'string') : [];
  }

  get size(): number { return this.list.length; }
  items(): readonly OutboxItem[] { return this.list; }

  private save(): void { this.kv.set(OUTBOX.storageKey, this.list); }

  /** Kuyruğa ekler. Aynı anahtarlı yolculuk varsa yok sayılır; bakım kaydı güncellenir. */
  enqueue(p: OutboxPayload, now: number): boolean {
    const key = outboxKey(p);
    const i = this.list.findIndex((x) => x.key === key);
    if (i >= 0) {
      if (p.kind !== 'maintenance') return false;
      this.list[i] = { ...this.list[i], ...p, key, nextAt: Math.min(this.list[i].nextAt, now) } as OutboxItem;
      this.save();
      return true;
    }
    this.list.push({ ...p, key, attempts: 0, nextAt: now, createdAt: now, lastError: null } as OutboxItem);
    if (this.list.length > this.maxItems) {
      this.list.sort((a, b) => a.createdAt - b.createdAt);
      this.dropped += this.list.length - this.maxItems;
      this.list = this.list.slice(this.list.length - this.maxItems);
    }
    this.save();
    return true;
  }

  /** Zamanı gelmiş kayıtlar (eskiden yeniye). */
  due(now: number): OutboxItem[] {
    return this.list.filter((x) => x.nextAt <= now).sort((a, b) => a.createdAt - b.createdAt);
  }

  /** En yakın deneme zamanı (boşsa null). */
  nextAttemptAt(): number | null {
    return this.list.length ? Math.min(...this.list.map((x) => x.nextAt)) : null;
  }

  markDone(keys: readonly string[]): void {
    const set = new Set(keys);
    this.list = this.list.filter((x) => !set.has(x.key));
    this.save();
  }

  /** Başarısız deneme: geçici hatada bekleme süresi uzar, kalıcı hatada kayıt atılır. */
  markFailed(keys: readonly string[], error: string, retryable: boolean, now: number): void {
    const set = new Set(keys);
    if (!retryable) {
      const before = this.list.length;
      this.list = this.list.filter((x) => !set.has(x.key));
      this.dropped += before - this.list.length;
    } else {
      for (const x of this.list) {
        if (!set.has(x.key)) continue;
        x.attempts += 1;
        x.lastError = error;
        x.nextAt = now + backoffMs(x.attempts);
      }
    }
    this.save();
  }

  /** Bağlantı geri geldiğinde ya da ayarlar değişince beklemeleri sıfırlar. */
  retryNow(now: number): void {
    for (const x of this.list) x.nextAt = Math.min(x.nextAt, now);
    this.save();
  }
}
