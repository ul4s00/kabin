import { describe, expect, it } from 'vitest';
import { assertReadOnly, checkReadOnlyCommand, ReadOnlyViolation } from '../src/core/obd/readOnlyGuard';
import { decodeMode01, decodeSupportedPids, pidRequest } from '../src/core/obd/pids';
import { decodeDtc, parseDtcResponse } from '../src/core/dtc/parse';
import { describeDtc } from '../src/core/dtc/dtcDb';

describe('salt-okunur güvence', () => {
  it.each(['010C', '01 0D', '03', '07', '0902', 'ATZ', 'ATE0', 'ATSP0', '0A'])('izin verir: %s', (c) => {
    expect(checkReadOnlyCommand(c).ok).toBe(true);
  });
  it.each([
    ['04', 'arıza silme'], ['08', 'kontrol'], ['2E F1 90 00', 'veri yazma'], ['27 01', 'güvenlik erişimi'],
    ['10 03', 'oturum'], ['31 01 FF 00', 'rutin'], ['ATSH7E0', 'başlık'], ['ATMA', 'izinsiz AT'],
    ['3B', 'KWP yazma'], ['STPX', 'STN'], ['01;04', 'enjeksiyon'], ['', 'boş'], ['010C0D0F11', 'uzun istek'],
  ])('reddeder: %s (%s)', (c) => {
    expect(checkReadOnlyCommand(c).ok).toBe(false);
  });
  it('assertReadOnly hata fırlatır', () => {
    expect(() => assertReadOnly('04')).toThrow(ReadOnlyViolation);
    expect(assertReadOnly('01 0c')).toBe('010C');
  });
});

describe('PID çözümleme', () => {
  it('devir, hız, sıcaklık, voltaj', () => {
    expect(decodeMode01('41 0C 1A F8\r\r>')).toEqual({ pid: 0x0c, key: 'rpm', value: 1726 });
    expect(decodeMode01('41 0D 3C')?.value).toBe(60);
    expect(decodeMode01('41 05 7B')?.value).toBe(83);
    expect(decodeMode01('41 42 37 1E')?.value).toBeCloseTo(14.11, 2);
    expect(decodeMode01('41 10 0B B8')?.value).toBe(30);
  });
  it('desteklenmeyen/hatalı yanıt', () => {
    expect(decodeMode01('NO DATA')).toBeNull();
    expect(decodeMode01('7F 01 12')).toBeNull();
    expect(decodeMode01('41 0C')).toBeNull();
  });
  it('desteklenen PID maskesi', () => {
    // BE 1F A8 13: 01,03,04,05,06,07,0C,0D,0E,0F,10,11,13,15,1C,1F,20
    expect(decodeSupportedPids('41 00 BE 1F A8 13', 0x00)).toEqual(
      [0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x13, 0x15, 0x1c, 0x1f, 0x20]);
  });
  it('istek biçimi', () => { expect(pidRequest(0x5e)).toBe('015E'); });
});

describe('arıza kodları', () => {
  it('bayt → kod', () => {
    expect(decodeDtc(0x01, 0x33)).toBe('P0133');
    expect(decodeDtc(0x42, 0x17)).toBe('C0217');
    expect(decodeDtc(0xc1, 0x00)).toBe('U0100');
    expect(decodeDtc(0x24, 0x2f)).toBe('P242F');
    expect(decodeDtc(0, 0)).toBeNull();
  });
  it('CAN mod 03 yanıtı, çok ECU', () => {
    expect(parseDtcResponse('43 02 02 17 00 87\r43 01 24 63\r\r>')).toEqual(['P0217', 'P0087', 'P2463']);
    expect(parseDtcResponse('43 00')).toEqual([]);
    expect(parseDtcResponse('NO DATA')).toEqual([]);
  });
  it('açıklama: bilinen ve bilinmeyen', () => {
    expect(describeDtc('p0217')).toMatchObject({ code: 'P0217', severity: 'critical', known: true });
    const u = describeDtc('P1234');
    expect(u.known).toBe(false);
    expect(u.title).toContain('Üreticiye özel');
    expect(describeDtc('P0455').title).toContain('Yardımcı emisyon');
  });
});
