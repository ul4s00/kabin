import type { ConnectionStatus, DataOrigin, SensorKey, TelemetrySample, Unsubscribe } from '../types';

/**
 * Araç verisi kaynağı. Bilerek SALT-OKUNURDUR: arıza kodu silme, ECU'ya
 * yazma veya aktüatör sürme yöntemi yoktur ve eklenmeyecektir.
 *
 * Uygulamalar:
 *  - SimulatedSource (bu pakette)          origin = 'sim'
 *  - AndroidObdSource (Android kabuğu, ELM327 Bluetooth) origin = 'real'  — Aşama 2
 */
export interface TelemetrySource {
  readonly origin: DataOrigin;
  readonly label: string;
  start(): void;
  stop(): void;
  onSample(fn: (s: TelemetrySample) => void): Unsubscribe;
  onStatus(fn: (s: ConnectionStatus) => void): Unsubscribe;
  status(): ConnectionStatus;
  /** Bu araçta desteklenen sensörler (gerçek araçta PID 0100/0120/0140 ile öğrenilir). */
  supportedSensors(): SensorKey[];
  /** Kayıtlı (03) ve bekleyen (07) arıza kodları. */
  readDtcs(): Promise<{ stored: string[]; pending: string[] }>;
}
