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
import { SpeedHistory } from '../core/trip/SpeedHistory';
import { LocalStorageStore, scoped, type KeyValueStore } from '../core/store/kv';
import type { TelemetrySource } from '../core/telemetry/source';
import { TripComputer, type TripRecord, type TripStats } from '../core/trip/TripComputer';
import { TripStore } from '../core/trip/TripStore';
import type { ConnectionStatus, DataOrigin, TelemetrySample } from '../core/types';
import type { AndroidBridge, BridgeHost } from '../platform/AndroidBridge';
import { AndroidObdSource } from '../platform/AndroidObdSource';
import type { PlatformBridge } from '../platform/PlatformBridge';
import { selectPlatform } from '../platform/select';
import type { WebUpdate } from '../shared/api';
import type { SyncService } from '../sync/SyncService';
import { createSync } from './appSync';
import { wireApp } from './appWiring';
import { seedSimData } from './simSeed';
import { isNight, loadSettings, type Settings } from './settings';

export type ChangeKind = 'sample' | 'status' | 'drive' | 'settings' | 'trips' | 'alert' | 'sync';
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
  /** Android kabuğundaysa yerel köprü (konum, kontak, gece olayları) */
  readonly android: AndroidBridge | null;
  readonly sync: SyncService;
  readonly speedTrace = new SpeedHistory(60);
  readonly finishedTrips = new Emitter<TripRecord>();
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
  ignitionOn = true;
  /** Ünitenin gece sinyali (far / gece modu); yoksa null → gün doğumu/batımı */
  nativeNight: boolean | null = null;
  availableUpdate: WebUpdate | null = null;
  private trip: TripComputer | null = null;
  private lastSampleT: number | null = null;
  private chargeLowS = 0;

  constructor(opts: { scenario?: SimulatedSource['scenario']; forceSim?: boolean; host?: BridgeHost } = {}) {
    this.settings = loadSettings(this.kv);
    const platform = selectPlatform(opts.host ?? window, (m) => this.toast(m));
    this.bridge = platform.bridge;
    this.android = platform.android;
    // Köprü varsa gerçek OBD; yoksa (ya da ?source=sim) simülasyon. İkisi asla aynı kayda karışmaz.
    if (this.android && !opts.forceSim) {
      this.sim = null;
      this.source = new AndroidObdSource(this.android);
    } else {
      this.sim = new SimulatedSource({ scenario: opts.scenario ?? 'mixed' });
      this.source = this.sim;
    }
    this.origin = this.source.origin;
    this.data = scoped(this.kv, this.origin);
    this.conn = this.source.status();
    this.estimator = new FuelEstimator(this.data.get('fuel.calibration', 1));
    this.trips = new TripStore(this.data);
    this.book = new MaintenanceBook(this.data);
    if (this.origin === 'sim') seedSimData(this.data, this.book, this.trips);
    this.assistant = new Assistant([
      new OfflineProvider(),
      new ServerProvider({ baseUrl: () => this.settings.serverUrl || null, deviceToken: () => this.deviceToken() || null }),
    ]);

    this.source.onStatus((s) => this.onStatus(s));
    this.source.onSample((s) => this.onSample(s));
    this.guard.changes.on(() => this.changes.emit('drive'));
    window.addEventListener('pagehide', () => this.endTrip());

    this.sync = createSync(this);
    wireApp(this);
  }

  start(): void { this.source.start(); this.sync.start(); }

  /** Kontak açıldı/kapandı (Android olayı ya da simülasyon paneli). */
  setIgnition(on: boolean): void {
    if (this.ignitionOn === on) return;
    this.ignitionOn = on;
    if (on) { this.source.start(); return; }
    this.endTrip();
    if (this.sim) this.sim.stop();
    this.sync.ignitionOff();
    this.changes.emit('status');
  }

  // ---- Sunucu ----
  deviceToken(): string { return this.kv.get<string>('device.token', ''); }

  /** Sunucu adresi + cihaz jetonu (yalnızca park hâlinde, ayarlardan). */
  setServer(url: string, token: string): void {
    const first = !this.sync.configured;
    this.kv.set('device.token', token.trim());
    this.updateSettings({ serverUrl: url.trim().replace(/\/+$/, '') });
    if (first && this.sync.configured) this.sync.backfill(this.trips.list(this.origin));
    this.sync.configChanged();
  }

  get driving(): boolean { return this.guard.driving; }
  get night(): boolean { return isNight(this.settings, new Date(), this.nativeNight); }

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
    this.speedTrace.push(s.t, s.speedKmh);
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
      this.finishedTrips.emit(rec);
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
}
