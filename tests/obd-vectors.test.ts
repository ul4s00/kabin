import { describe, expect, it } from 'vitest';
import vectors from '../shared/obd-vectors.json';
import { checkReadOnlyCommand } from '../src/core/obd/readOnlyGuard';
import { decodeMode01, decodeSupportedPids, decodeSupportedPidsLine, pidRequest } from '../src/core/obd/pids';
import { decodeDtc, parseDtcResponse } from '../src/core/dtc/parse';
import { SENSOR_KEYS } from '../src/core/types';

/**
 * Ortak test vektörleri: aynı dosyayı Android tarafındaki Kotlin çekirdeği
 * (android/obd-core) de doğrular. Böylece iki dildeki salt-okunur kilit ve
 * çözümleyiciler birbirinden ayrışamaz.
 */
interface DtcVector { raw: string; mode: string; can: boolean; codes: string[]; note: string; tsKnownGap?: boolean }
const gapNote = (v: DtcVector): string => (v.tsKnownGap ? ' [eskiden yalnızca Kotlin]' : '');

const hex = (s: string): number => parseInt(s, 16);
const dtcMode = (m: string): '03' | '07' | '0A' => {
  if (m === '03' || m === '07' || m === '0A') return m;
  throw new Error(`Geçersiz mod: ${m}`);
};

describe('ortak vektörler: salt-okunur güvence', () => {
  it.each(vectors.guard.allowed.map((v) => [JSON.stringify(v.input), v] as const))('izin verir: %s', (_, v) => {
    expect(checkReadOnlyCommand(v.input)).toEqual({ ok: true, normalized: v.normalized });
  });
  it.each(vectors.guard.forbidden.map((v) => [JSON.stringify(v.input), v] as const))('reddeder: %s', (_, v) => {
    expect(checkReadOnlyCommand(v.input)).toEqual({ ok: false, reason: v.reason });
  });
});

describe('ortak vektörler: Mod 01', () => {
  it.each(vectors.pidRequests)('istek $pid → $request', (v) => {
    expect(pidRequest(hex(v.pid))).toBe(v.request);
  });
  it.each(vectors.mode01.map((v) => [JSON.stringify(v.raw), v] as const))('çözer: %s', (_, v) => {
    const r = decodeMode01(v.raw);
    if (v.pid === null || v.key === null || v.value === null) {
      expect(r).toBeNull();
      return;
    }
    expect(r).not.toBeNull();
    expect(r?.pid).toBe(hex(v.pid));
    expect(r?.key).toBe(v.key);
    expect(r?.value).toBeCloseTo(v.value, 9);
  });
  // Kotlin `Pids.decodeSupported` ilk satıra bakar; bu vektörlerde birleşim ilk satırla aynı.
  it.each(vectors.supportedPids.map((v) => [JSON.stringify(v.raw), v] as const))('desteklenen maske: %s', (_, v) => {
    expect(decodeSupportedPidsLine(v.raw, hex(v.base))).toEqual(v.pids.map(hex));
    expect(decodeSupportedPids(v.raw, hex(v.base))).toEqual(v.pids.map(hex));
  });
  it.each(vectors.supportedPidsMultiEcu.map((v) => [v.note, v] as const))('çok ECU maske birleşimi: %s', (_, v) => {
    expect(decodeSupportedPids(v.raw, hex(v.base))).toEqual(v.pids.map(hex));
  });
});

describe('ortak vektörler: arıza kodları', () => {
  it.each(vectors.dtcBytes)('$a $b → $code', (v) => {
    expect(decodeDtc(hex(v.a), hex(v.b))).toBe(v.code);
  });
  const dtcs: DtcVector[] = vectors.dtcResponses;
  for (const v of dtcs) {
    // tsKnownGap vektörleri (ISO-TP çok çerçeveli) artık TS'te de çözülür: atlanan vektör yok.
    const name = `${v.mode} ${v.can ? 'CAN' : 'CAN dışı'}: ${v.note}${gapNote(v)}`;
    it(name, () => { expect(parseDtcResponse(v.raw, dtcMode(v.mode), v.can)).toEqual(v.codes); });
  }
  it('çok çerçeveli vektörler kapsanıyor (ISO-TP eşliği)', () => {
    expect(dtcs.filter((v) => /\r0: /.test(v.raw)).length).toBeGreaterThanOrEqual(4);
  });
});

describe('ortak vektörler: TelemetrySample alan adları', () => {
  it('Kotlin JSON çıktısıyla aynı alanlar', () => {
    expect([...SENSOR_KEYS, 't', 'origin']).toEqual(vectors.telemetrySampleKeys);
  });
});
