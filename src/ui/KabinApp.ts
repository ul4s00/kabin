import { Assistant } from '../core/assistant/Assistant';
import { KvMemory } from '../core/assistant/memory';
import { OfflineProvider } from '../core/assistant/OfflineProvider';
import { ServerProvider } from '../core/assistant/ServerProvider';
import type { AssistantAction, AssistantContext, AssistantReply } from '../core/assistant/types';
import { ALERTS } from '../core/config';
import { DriveGuard } from '../core/drive/DriveGuard';
import { Emitter } from '../core/events';
import { FuelEstimator } from '../core/fuel/FuelEstimator';
import { MaintenanceBook } from '../core/maintenance/maintenance';
import { SimulatedSource } from '../core/sim/SimulatedSource';
import { LocalStorageStore, scoped, type KeyValueStore } from '../core/store/kv';
import type { TelemetrySource } from '../core/telemetry/source';
import { TripComputer, type TripStats } from '../core/trip/TripComputer';
import { TripStore } from '../core/trip/TripStore';
import type { ConnectionStatus, DataOrigin, TelemetrySample } from '../core/types';
import type { PlatformBridge } from '../platform/PlatformBridge';
import { WebMockBridge } from '../platform/WebMockBridge';
import { isoToday } from './format';
import { isNight, loadSettings, type Settings } from './settings';

export type ChangeKind = 'sample' | 'status' | 'drive' | 'settings' | 'trips' | 'alert';
export type ToastKind = 'info' | 'warn' | 'critical';
export interface Alert { id: string; kind: ToastKind; text: string }

/**
 * Uygulama çekirdeği: veri kaynağı, yolculuk, bakım, asistan ve ayarları
 * birbirine bağlar. Ekranlar yalnızca bunu okur ve `changes` olayına abone olur.
 */
export class KabinApp {
  readonly kv: KeyValueStore = new LocalStorageStore();
  readonly origin: DataOrigin;
  /** Bu kaynağa ait araç verisi (yolculuk, bakım, kalibrasyon) — sim ve gerçek ayrı */
  readonly data: KeyValueStore;
  readonly source: TelemetrySource;
  readonly sim: SimulatedSource | null;
  readonly bridge: PlatformBridge;
  readonly guard = new DriveGuard();
  readonly estimator: FuelEstimator;
  readonly trips: TripStore;
  readonly book: MaintenanceBook;
  readonly memory = new KvMemory(scoped(this.kv, 'personal'));
  readonly assistant: Assistant;
  readonly changes = new Emitter<ChangeKind>();
  readonly toasts = new Emitter<{ text: string; kind: ToastKind }>();

  settings: Settings;
  latest: TelemetrySample | null = null;
  conn: ConnectionStatus;
  tripStats: TripStats | null = null;
  alerts: Alert[] = [];
  private trip: TripComputer | null = null;
  private lastSampleT: number | null = null;
  private chargeLowS = 0;

  constructor(opts: { scenario?: SimulatedSource['scenario'] } = {}) {
    this.settings = loadSettings(this.kv);
    // Aşama 1'de Android köprüsü varsa gerçek kaynak seçilecek. Şimdilik yalnızca simülasyon.
    this.sim = new SimulatedSource({ scenario: opts.scenario ?? 'mixed' });
    this.source = this.sim;
    this.origin = this.source.origin;
    this.data = scoped(this.kv, this.origin);
    this.conn = this.source.status();
    this.bridge = new WebMockBridge((m) => this.toast(m));
    this.estimator = new FuelEstimator(this.data.get('fuel.calibration', 1));
    this.trips = new TripStore(this.data);
    this.book = new MaintenanceBook(this.data);
    if (this.origin === 'sim') this.seedSimData();
    this.assistant = new Assistant([
      new OfflineProvider(),
      new ServerProvider({ baseUrl: () => this.settings.serverUrl || null, deviceToken: () => this.kv.get<string | null>('device.token', null) }),
    ]);

    this.source.onStatus((s) => this.onStatus(s));
    this.source.onSample((s) => this.onSample(s));
    this.guard.changes.on(() => this.changes.emit('drive'));
    window.addEventListener('pagehide', () => this.endTrip());
  }

  start(): void { this.source.start(); }

  get driving(): boolean { return this.guard.driving; }
  get night(): boolean { return isNight(this.settings, new Date()); }

  updateSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    this.kv.set('settings', this.settings);
    this.changes.emit('settings');
  }

  toast(text: string, kind: ToastKind = 'info'): void { this.toasts.emit({ text, kind }); }

  /** Sürüşte engellenen işlemler için sarmalayıcı. */
  parkedOnly(fn: () => void): () => void {
    return () => {
      if (this.driving) this.toast('Bu işlem araç dururken kullanılabilir.', 'warn');
      else fn();
    };
  }

  // ---- Yolculuk ----
  private onStatus(s: ConnectionStatus): void {
    this.conn = s;
    if (s.state === 'connected' && !this.trip) {
      this.trip = new TripComputer(this.estimator, this.origin, Date.now());
      this.tripStats = this.trip.current();
    }
    if (s.state === 'disconnected') this.endTrip();
    this.changes.emit('status');
  }

  private onSample(s: TelemetrySample): void {
    const dt = this.lastSampleT === null ? 0 : (s.t - this.lastSampleT) / 1000;
    this.lastSampleT = s.t;
    this.latest = s;
    this.guard.update(s.speedKmh, dt);
    if (this.trip) this.tripStats = this.trip.push(s);
    this.checkAlerts(s, dt);
    this.changes.emit('sample');
  }

  endTrip(): void {
    if (!this.trip) return;
    const rec = this.trip.finish(Date.now());
    this.trip = null;
    this.tripStats = null;
    this.lastSampleT = null;
    if (rec) {
      this.trips.add(rec);
      this.book.addDistance(rec.distanceKm);
      this.data.set('fuel.sinceFillL', this.data.get('fuel.sinceFillL', 0) + rec.fuelL);
      this.changes.emit('trips');
    }
  }

  /** Depo doldurma ile yakıt tahminini kalibre et. */
  calibrateFuel(actualL: number): number | null {
    const estimated = this.data.get('fuel.sinceFillL', 0) + (this.tripStats?.fuelL ?? 0);
    if (estimated < 1) return null;
    const factor = this.estimator.calibrate(estimated, actualL);
    this.data.set('fuel.calibration', factor);
    this.data.set('fuel.sinceFillL', 0);
    return factor;
  }

  // ---- Uyarılar ----
  private setAlert(id: string, on: boolean, kind: ToastKind, text: string): void {
    const has = this.alerts.some((a) => a.id === id);
    if (on && !has) {
      this.alerts = [...this.alerts, { id, kind, text }];
      this.changes.emit('alert');
      if (this.settings.voiceReplies) this.speakHook?.(text);
    } else if (!on && has) {
      this.alerts = this.alerts.filter((a) => a.id !== id);
      this.changes.emit('alert');
    }
  }

  speakHook: ((text: string) => void) | null = null;

  private checkAlerts(s: TelemetrySample, dt: number): void {
    if (s.coolantC !== null) {
      const hot = this.alerts.some((a) => a.id === 'coolant');
      this.setAlert('coolant', hot ? s.coolantC >= ALERTS.coolantHighC - 5 : s.coolantC >= ALERTS.coolantHighC,
        'critical', `Motor sıcaklığı yüksek: ${s.coolantC} °C. Güvenli bir yerde dur.`);
    }
    if (s.batteryV !== null && (s.rpm ?? 0) > 300) {
      this.chargeLowS = s.batteryV < ALERTS.batteryChargeLowV ? this.chargeLowS + dt : 0;
      this.setAlert('charge', this.chargeLowS > 10, 'warn', 'Şarj voltajı düşük. Dinamo kontrol edilmeli.');
    }
  }

  // ---- Asistan ----
  assistantContext(): AssistantContext {
    return {
      origin: this.origin,
      latest: () => this.latest,
      trip: () => this.tripStats,
      dtcs: async () => { const d = await this.source.readDtcs(); return [...d.stored, ...d.pending]; },
      maintenance: () => this.book.status(Date.now()),
      memory: this.memory,
      now: () => new Date(),
      // "Çevrimiçi" = AI sunucusuna ulaşılabilir: internet var VE sunucu adresi ayarlı
      online: () => this.bridge.online() && this.settings.serverUrl.length > 0,
      driving: () => this.driving,
    };
  }

  async ask(text: string): Promise<AssistantReply> {
    const reply = await this.assistant.ask(text, this.assistantContext());
    for (const a of reply.actions) this.perform(a);
    return reply;
  }

  navigateHook: ((screen: Extract<AssistantAction, { type: 'open' }>['screen']) => void) | null = null;

  perform(a: AssistantAction): void {
    switch (a.type) {
      case 'navigate': void this.bridge.navigate(a.destination); break;
      case 'media': this.bridge.mediaCommand(a.command); break;
      case 'theme': this.updateSettings({ theme: a.mode }); break;
      case 'open': this.navigateHook?.(a.screen); break;
    }
  }

  /** Simülasyon kayıtları boşsa örnek veriler (gerçek kayıtlara asla yazılmaz). */
  private seedSimData(): void {
    if (this.data.get('seeded', false)) return;
    this.book.setOdometer(98400);
    const today = new Date();
    const ago = (months: number) => isoToday(new Date(today.getFullYear(), today.getMonth() - months, today.getDate()));
    this.book.markDone('oil', 84200, ago(11));
    this.book.markDone('fuel-filter', 70100, ago(20));
    this.book.markDone('air-filter', 84200, ago(11));
    this.book.markDone('cabin-filter', 84200, ago(11));
    this.book.markDone('brake-fluid', null, ago(14));
    this.data.set('seeded', true);
  }
}
