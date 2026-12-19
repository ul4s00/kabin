/**
 * Çekirdek veri tipleri. Bu klasör (src/core) DOM'a ve Android'e bağlı değildir;
 * aynı mantık kafa ünitesinde, iPhone PWA'sında ve sunucuda kullanılabilsin diye.
 */

/** Verinin kaynağı. Gerçek ve simülasyon verisi hiçbir zaman aynı kayda karışmaz. */
export type DataOrigin = 'sim' | 'real';

/** OBD'den okunabilen sensörler. Araç desteklemiyorsa değer `null` olur. */
export interface SensorValues {
  speedKmh: number | null;
  rpm: number | null;
  coolantC: number | null;
  intakeC: number | null;
  batteryV: number | null;
  engineLoadPct: number | null;
  throttlePct: number | null;
  mafGs: number | null;
  /** Emme manifoldu mutlak basıncı (kPa). Turbo basıncı ≈ map - atmosfer. */
  mapKpa: number | null;
  /** PID 0x5E. Çoğu eski dizel ECU desteklemez. */
  fuelRateLh: number | null;
}

export type SensorKey = keyof SensorValues;

export interface TelemetrySample extends SensorValues {
  /** Unix zamanı (ms) */
  t: number;
  origin: DataOrigin;
}

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ConnectionStatus {
  state: ConnectionState;
  origin: DataOrigin;
  detail?: string;
}

export type Unsubscribe = () => void;

export const SENSOR_KEYS: readonly SensorKey[] = [
  'speedKmh', 'rpm', 'coolantC', 'intakeC', 'batteryV', 'engineLoadPct',
  'throttlePct', 'mafGs', 'mapKpa', 'fuelRateLh',
];

export function emptySensors(): SensorValues {
  return {
    speedKmh: null, rpm: null, coolantC: null, intakeC: null, batteryV: null,
    engineLoadPct: null, throttlePct: null, mafGs: null, mapKpa: null, fuelRateLh: null,
  };
}
