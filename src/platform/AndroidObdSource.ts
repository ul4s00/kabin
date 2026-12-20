import { Emitter } from '../core/events';
import type { TelemetrySource } from '../core/telemetry/source';
import type { ConnectionStatus, SensorKey, TelemetrySample, Unsubscribe } from '../core/types';
import type { AndroidBridge } from './AndroidBridge';

export const DTC_TIMEOUT_MS = 15_000;

/**
 * Kotlin kabuğundaki ObdService'ten (ELM327, salt-okunur) örnek alan kaynak.
 * origin daima 'real'. Köprüden 'real' dışında bir origin gelirse örnek
 * REDDEDİLİR: simülasyon verisi gerçek kayıtlara asla karışmaz.
 */
export class AndroidObdSource implements TelemetrySource {
  readonly origin = 'real' as const;
  readonly label = 'OBD (ELM327)';
  /** origin'i 'real' olmayan, reddedilen örnek/durum sayısı */
  rejected = 0;
  private readonly samples = new Emitter<TelemetrySample>();
  private readonly statuses = new Emitter<ConnectionStatus>();
  private conn: ConnectionStatus = { state: 'disconnected', origin: 'real' };
  private lastDtcs: { stored: string[]; pending: string[] } = { stored: [], pending: [] };
  private waiting: Array<(d: { stored: string[]; pending: string[] }) => void> = [];
  private readonly offs: Unsubscribe[];

  constructor(private readonly bridge: AndroidBridge, private readonly opts: { dtcTimeoutMs?: number } = {}) {
    const initial = bridge.obdStatus();
    if (initial && initial.origin === 'real') this.conn = initial;
    this.offs = [
      bridge.on('obd.sample', (s) => {
        if (s.origin !== 'real') { this.rejected++; return; }
        this.samples.emit(s);
      }),
      bridge.on('obd.status', (s) => {
        if (s.origin !== 'real') { this.rejected++; return; }
        this.conn = s;
        this.statuses.emit(s);
      }),
      bridge.on('obd.dtcs', (d) => {
        this.lastDtcs = d;
        const w = this.waiting;
        this.waiting = [];
        w.forEach((fn) => fn(d));
      }),
    ];
  }

  start(): void { this.bridge.obdStart(); }
  stop(): void { this.bridge.obdStop(); }
  dispose(): void { this.offs.forEach((off) => off()); }

  onSample(fn: (s: TelemetrySample) => void): Unsubscribe { return this.samples.on(fn); }
  onStatus(fn: (s: ConnectionStatus) => void): Unsubscribe { return this.statuses.on(fn); }
  status(): ConnectionStatus { return this.conn; }
  supportedSensors(): SensorKey[] { return this.bridge.obdSupported(); }

  /** Sonuç `obd.dtcs` olayıyla gelir; zaman aşımında bilinen son liste döner. */
  readDtcs(): Promise<{ stored: string[]; pending: string[] }> {
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (d: { stored: string[]; pending: string[] }) => {
        clearTimeout(timer);
        this.waiting = this.waiting.filter((f) => f !== finish);
        resolve({ stored: [...d.stored], pending: [...d.pending] });
      };
      this.waiting.push(finish);
      timer = setTimeout(() => finish(this.lastDtcs), this.opts.dtcTimeoutMs ?? DTC_TIMEOUT_MS);
      this.bridge.obdReadDtcs();
    });
  }
}
