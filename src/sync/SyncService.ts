import { Emitter } from '../core/events';
import type { KeyValueStore } from '../core/store/kv';
import type { TripRecord } from '../core/trip/TripComputer';
import type { DeviceInfo, ParkLocation, VehicleSnapshot, WebUpdate } from '../shared/api';
import { ApiFailure, failureText, type ServerClient } from './ServerClient';
import type { MaintenancePayload, OutboxItem, SyncQueue } from './SyncQueue';

export const SYNC = {
  tickMs: 5_000,
  snapshotEveryMs: 30_000,
  updateEveryMs: 24 * 3_600_000,
  tripBatch: 50,
  backfillTrips: 50,
} as const;

export type SyncState = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'unauthorized';

export interface SyncStatus {
  state: SyncState;
  lastSyncAt: number | null;
  lastError: string | null;
  pending: number;
}

export interface SyncDeps {
  client: ServerClient;
  queue: SyncQueue;
  /** Eşitleme meta verisi (son güncelleme denetimi, bakım imzası) */
  kv: KeyValueStore;
  now: () => number;
  online: () => boolean;
  snapshot: () => Promise<VehicleSnapshot | null>;
  maintenance: () => MaintenancePayload;
  lastLocation: () => { lat: number; lon: number; accuracyM: number | null; at: number } | null;
  appVersion: string;
}

/** "1.2.10" > "1.2.9" gibi basit sürüm karşılaştırması. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Kafa ünitesi ↔ sunucu eşitlemesi. Çevrimiçiyken ~30 sn'de bir ve uyarı
 * değişince anlık durum; yolculuk bitince yolculuk; bakım değişince bakım;
 * kontak kapanınca park konumu; günde bir arayüz güncellemesi denetimi.
 * Sim verisi de `origin: 'sim'` ile gider; sunucu ayrı tutar.
 */
export class SyncService {
  readonly changes = new Emitter<SyncStatus>();
  readonly updates = new Emitter<WebUpdate>();
  private st: SyncStatus;
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy: Promise<void> | null = null;
  private lastSnapshotAt = 0;
  private lastSnapshotSampleAt: number | null = null;
  private alertsDirty = false;
  /** Bu turda kalıcı (yeniden denenmeyecek) bir hata oldu mu */
  private roundError: string | null = null;

  constructor(private readonly d: SyncDeps) {
    this.st = { state: 'idle', lastSyncAt: d.kv.get<number | null>('sync.lastSyncAt', null), lastError: null, pending: d.queue.size };
  }

  get status(): SyncStatus { return { ...this.st }; }
  get configured(): boolean { return this.d.client.configured; }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), SYNC.tickMs);
    void this.tick();
  }

  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  // ---- Olaylar ----
  notifyAlertsChanged(): void { this.alertsDirty = true; void this.tick(); }

  tripFinished(rec: TripRecord): void {
    this.d.queue.enqueue({ kind: 'trip', payload: rec }, this.d.now());
    void this.tick();
  }

  /** Mevcut yolculuk geçmişini kuyruğa ekler (sunucu id ile tekilleştirir). */
  backfill(trips: readonly TripRecord[]): void {
    const now = this.d.now();
    for (const t of trips.slice(0, SYNC.backfillTrips)) this.d.queue.enqueue({ kind: 'trip', payload: t }, now);
    void this.tick();
  }

  ignitionOff(): void {
    const loc = this.d.lastLocation();
    if (loc) {
      const p: ParkLocation = { lat: loc.lat, lon: loc.lon, accuracyM: loc.accuracyM, at: loc.at, source: 'headunit' };
      this.d.queue.enqueue({ kind: 'park', payload: p }, this.d.now());
    }
    this.alertsDirty = true; // son durumu da gönder
    void this.tick();
  }

  /** Ayarlar değişti: beklemeleri sıfırla ve hemen dene. */
  configChanged(): void { this.d.queue.retryNow(this.d.now()); void this.tick(); }

  /** "Bağlantıyı dene": GET /v1/me */
  async testConnection(): Promise<DeviceInfo> {
    try {
      const me = await this.d.client.me();
      this.d.queue.retryNow(this.d.now());
      this.set({ state: 'idle', lastError: null });
      return me;
    } catch (e) {
      this.fail(e);
      throw e;
    }
  }

  // ---- Döngü ----
  /** Bir eşitleme turu. Aynı anda tek tur çalışır; testler doğrudan çağırır. */
  tick(): Promise<void> {
    if (!this.busy) this.busy = this.run().finally(() => { this.busy = null; });
    return this.busy;
  }

  private async run(): Promise<void> {
    if (!this.d.client.configured) { this.set({ state: 'off' }); return; }
    if (!this.d.online()) { this.set({ state: 'offline' }); return; }
    const now = this.d.now();
    this.checkMaintenance(now);
    this.roundError = null;
    try {
      await this.sendSnapshot(now);
      await this.flushQueue();
      await this.checkUpdate(now);
      this.set({ state: this.roundError ? 'error' : 'idle', lastError: this.roundError });
    } catch (e) {
      this.fail(e);
    }
  }

  private checkMaintenance(now: number): void {
    const m = this.d.maintenance();
    const sigKey = `sync.mntSig.${m.origin}`;
    const sig = JSON.stringify(m);
    if (this.d.kv.get<string | null>(sigKey, null) === sig) return;
    this.d.queue.enqueue({ kind: 'maintenance', payload: m }, now);
    this.d.kv.set(sigKey, sig);
  }

  private async sendSnapshot(now: number): Promise<void> {
    const timeDue = now - this.lastSnapshotAt >= SYNC.snapshotEveryMs;
    if (!timeDue && !this.alertsDirty) return;
    const snap = await this.d.snapshot();
    // Yeni örnek yoksa (kontak kapalı) ve uyarı değişmediyse göndermeye gerek yok
    if (!snap || (!this.alertsDirty && snap.at === this.lastSnapshotSampleAt)) return;
    this.alertsDirty = false;
    this.lastSnapshotAt = now;
    try {
      await this.d.client.postSnapshot(snap);
    } catch (e) {
      // Anlık durum kuyruğa girmez (yalnızca en yenisi önemli); kalıcı hata turu durdurmaz
      if (e instanceof ApiFailure && !e.retryable) { this.roundError = failureText(e); return; }
      throw e;
    }
    this.lastSnapshotSampleAt = snap.at;
    this.succeeded();
  }

  private async flushQueue(): Promise<void> {
    const due = this.d.queue.due(this.d.now());
    const trips = due.filter((x): x is Extract<OutboxItem, { kind: 'trip' }> => x.kind === 'trip').slice(0, SYNC.tripBatch);
    if (trips.length) {
      await this.attempt(trips, () => this.d.client.syncTrips({ trips: trips.map((t) => t.payload) }));
    }
    for (const item of due) {
      if (item.kind === 'maintenance') await this.attempt([item], () => this.d.client.putMaintenance(item.payload));
      if (item.kind === 'park') await this.attempt([item], () => this.d.client.postPark(item.payload));
    }
  }

  /** Bir grup kuyruk kaydını gönderir. Geçici hatada turu durdurur (ApiFailure yukarı çıkar). */
  private async attempt(items: OutboxItem[], send: () => Promise<unknown>): Promise<void> {
    const keys = items.map((i) => i.key);
    try {
      this.set({ state: 'syncing' });
      await send();
      this.d.queue.markDone(keys);
      this.succeeded();
    } catch (e) {
      const f = e instanceof ApiFailure ? e : new ApiFailure('network', String(e));
      this.d.queue.markFailed(keys, failureText(f), f.retryable, this.d.now());
      if (f.retryable) throw f;
      this.roundError = failureText(f);
    }
  }

  private async checkUpdate(now: number): Promise<void> {
    const last = this.d.kv.get<number | null>('sync.update.lastCheck', null);
    if (last !== null && now - last < SYNC.updateEveryMs) return;
    const u = await this.d.client.webUpdate();
    this.d.kv.set('sync.update.lastCheck', now);
    if (!u || typeof u.version !== 'string') return;
    if (compareVersions(u.version, this.d.appVersion) <= 0) return;
    if (this.d.kv.get<string | null>('sync.update.notified', null) === u.version) return;
    this.d.kv.set('sync.update.notified', u.version);
    this.updates.emit(u);
  }

  private succeeded(): void {
    const at = this.d.now();
    this.d.kv.set('sync.lastSyncAt', at);
    this.set({ lastSyncAt: at });
  }

  private fail(e: unknown): void {
    const f = e instanceof ApiFailure ? e : new ApiFailure('network', String(e));
    this.set({ state: f.kind === 'unauthorized' ? 'unauthorized' : f.kind === 'config' ? 'off' : 'error', lastError: failureText(f) });
  }

  private set(patch: Partial<SyncStatus>): void {
    const next: SyncStatus = { ...this.st, ...patch, pending: this.d.queue.size };
    const changed = (Object.keys(next) as (keyof SyncStatus)[]).some((k) => next[k] !== this.st[k]);
    this.st = next;
    if (changed) this.changes.emit(this.status);
  }
}
