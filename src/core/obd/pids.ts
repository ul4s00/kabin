import type { SensorKey } from '../types';

/**
 * SAE J1979 Mod 01 PID çözümleme. Gerçek araç yolunun temeli;
 * simülasyon bunu kullanmaz, ama birim testleri gerçek yanıt örnekleriyle sınar.
 */
export interface PidDef {
  pid: number;
  key: SensorKey;
  bytes: number;
  decode: (b: number[]) => number;
}

export const PIDS: readonly PidDef[] = [
  { pid: 0x04, key: 'engineLoadPct', bytes: 1, decode: ([a]) => (a * 100) / 255 },
  { pid: 0x05, key: 'coolantC', bytes: 1, decode: ([a]) => a - 40 },
  { pid: 0x0b, key: 'mapKpa', bytes: 1, decode: ([a]) => a },
  { pid: 0x0c, key: 'rpm', bytes: 2, decode: ([a, b]) => (256 * a + b) / 4 },
  { pid: 0x0d, key: 'speedKmh', bytes: 1, decode: ([a]) => a },
  { pid: 0x0f, key: 'intakeC', bytes: 1, decode: ([a]) => a - 40 },
  { pid: 0x10, key: 'mafGs', bytes: 2, decode: ([a, b]) => (256 * a + b) / 100 },
  { pid: 0x11, key: 'throttlePct', bytes: 1, decode: ([a]) => (a * 100) / 255 },
  { pid: 0x42, key: 'batteryV', bytes: 2, decode: ([a, b]) => (256 * a + b) / 1000 },
  { pid: 0x5e, key: 'fuelRateLh', bytes: 2, decode: ([a, b]) => (256 * a + b) / 20 },
];

const BY_PID = new Map(PIDS.map((p) => [p.pid, p]));

/** "0C" gibi bir PID için gönderilecek istek. */
export function pidRequest(pid: number): string {
  return `01${pid.toString(16).padStart(2, '0').toUpperCase()}`;
}

/** ELM327 yanıtını bayt dizisine çevirir: "41 0C 1A F8\r\r>" → [0x41,0x0C,0x1A,0xF8] */
export function responseBytes(raw: string): number[] | null {
  const cleaned = raw.replace(/>/g, '').replace(/SEARCHING\.\.\./gi, '').trim();
  if (/NO DATA|ERROR|UNABLE|STOPPED|\?/i.test(cleaned)) return null;
  const hex = cleaned.split(/[\r\n]+/)[0].replace(/\s+/g, '');
  if (!/^([0-9A-Fa-f]{2})+$/.test(hex)) return null;
  const out: number[] = [];
  for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

export interface DecodedPid { pid: number; key: SensorKey; value: number }

export function decodeMode01(raw: string): DecodedPid | null {
  const bytes = responseBytes(raw);
  if (!bytes || bytes.length < 3 || bytes[0] !== 0x41) return null;
  const def = BY_PID.get(bytes[1]);
  if (!def || bytes.length < 2 + def.bytes) return null;
  return { pid: def.pid, key: def.key, value: def.decode(bytes.slice(2, 2 + def.bytes)) };
}

/**
 * Tek ECU satırının "desteklenen PID'ler" maskesi (0100, 0120, 0140…). 4 baytlık bit maskesi.
 * Örn. base=0x00 için bit 0 → PID 0x01. Yalnızca ilk satıra bakar.
 * Kotlin karşılığı: `Pids.decodeSupported`.
 */
export function decodeSupportedPidsLine(raw: string, base: number): number[] {
  const bytes = responseBytes(raw);
  if (!bytes || bytes.length < 6 || bytes[0] !== 0x41 || bytes[1] !== base) return [];
  const supported: number[] = [];
  for (let i = 0; i < 32; i++) {
    const byte = bytes[2 + Math.floor(i / 8)];
    if (byte & (0x80 >> (i % 8))) supported.push(base + i + 1);
  }
  return supported;
}

/**
 * "Desteklenen PID'ler" yanıtı. Çok ECU'lu araçta (motor + şanzıman…) her satır bir ECU'nun
 * maskesidir; sonuç tüm satırların birleşimidir (artan sırada, tekrarsız). Olumsuz/bozuk
 * satırlar yok sayılır. Kotlin karşılığı: `PidDiscovery.unionOfLines`.
 */
export function decodeSupportedPids(raw: string, base: number): number[] {
  const all = new Set<number>();
  for (const line of raw.split(/[\r\n]+/)) {
    for (const pid of decodeSupportedPidsLine(line, base)) all.add(pid);
  }
  return Array.from(all).sort((a, b) => a - b);
}
