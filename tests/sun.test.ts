import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCATION, isDaylight, sunTimes, validLocation } from '../src/core/sun';
import { SpeedHistory } from '../src/core/trip/SpeedHistory';
import { MemoryStore } from '../src/core/store/kv';
import { DEFAULT_SETTINGS, isNight, loadSettings } from '../src/ui/settings';

const MIN = 60_000;
/** Yerel saat (UTC ofsetiyle) → ms */
const at = (iso: string) => Date.parse(iso);

/**
 * Başvuru değerleri: yayımlanmış gün doğumu/batımı tabloları (ör. timeanddate,
 * NOAA hesaplayıcı). Tolerans ±5 dk.
 */
const CASES: Array<{ name: string; lat: number; lon: number; day: string; rise: string; set: string }> = [
  { name: 'İstanbul yaz gündönümü', lat: 41.01, lon: 28.98, day: '2024-06-21T12:00:00+03:00', rise: '2024-06-21T05:32:00+03:00', set: '2024-06-21T20:39:00+03:00' },
  { name: 'İstanbul kış gündönümü', lat: 41.01, lon: 28.98, day: '2024-12-21T12:00:00+03:00', rise: '2024-12-21T08:23:00+03:00', set: '2024-12-21T17:40:00+03:00' },
  { name: 'Londra yaz', lat: 51.5074, lon: -0.1278, day: '2024-06-21T12:00:00+01:00', rise: '2024-06-21T04:43:00+01:00', set: '2024-06-21T21:21:00+01:00' },
  { name: 'New York kış', lat: 40.7128, lon: -74.006, day: '2024-12-21T12:00:00-05:00', rise: '2024-12-21T07:16:00-05:00', set: '2024-12-21T16:32:00-05:00' },
];

describe('gün doğumu / batımı (NOAA)', () => {
  for (const c of CASES) {
    it(`${c.name} ±5 dk`, () => {
      const t = sunTimes(at(c.day), { lat: c.lat, lon: c.lon });
      expect(t.polar).toBeNull();
      expect(Math.abs((t.sunrise as number) - at(c.rise))).toBeLessThanOrEqual(5 * MIN);
      expect(Math.abs((t.sunset as number) - at(c.set))).toBeLessThanOrEqual(5 * MIN);
    });
  }

  it('gün içindeki her an aynı yerel güne bakar (güneş saatiyle, saat dilimi gerekmez)', () => {
    const a = sunTimes(at('2024-12-21T01:30:00+03:00'), DEFAULT_LOCATION);
    const b = sunTimes(at('2024-12-21T23:30:00+03:00'), DEFAULT_LOCATION);
    expect(a.sunrise).toBe(b.sunrise);
    // Gece yarısı ile güneş gece yarısı (~01:04) arasında bir önceki gün kullanılır: fark 1-2 dk
    const c = sunTimes(at('2024-12-21T00:30:00+03:00'), DEFAULT_LOCATION);
    expect(Math.abs((a.sunrise as number) - (c.sunrise as number) - 86_400_000)).toBeLessThan(3 * MIN);
  });

  it('kutup gündüzü ve gecesi (Tromsø)', () => {
    const p = { lat: 69.65, lon: 18.96 };
    expect(sunTimes(at('2024-06-21T12:00:00+02:00'), p).polar).toBe('day');
    expect(sunTimes(at('2024-12-21T12:00:00+01:00'), p).polar).toBe('night');
    expect(isDaylight(at('2024-06-21T01:00:00+02:00'), p)).toBe(true);
    expect(isDaylight(at('2024-12-21T12:00:00+01:00'), p)).toBe(false);
  });

  it('İstanbul’da öğlen gündüz, gece yarısı gece', () => {
    expect(isDaylight(at('2026-12-20T12:00:00+03:00'), DEFAULT_LOCATION)).toBe(true);
    expect(isDaylight(at('2026-12-20T07:30:00+03:00'), DEFAULT_LOCATION)).toBe(false);
    expect(isDaylight(at('2026-12-20T18:30:00+03:00'), DEFAULT_LOCATION)).toBe(false);
    expect(isDaylight(at('2026-12-20T00:00:00+03:00'), DEFAULT_LOCATION)).toBe(false);
  });

  it('konum doğrulama', () => {
    expect(validLocation({ lat: 41, lon: 29 })).toBe(true);
    expect(validLocation({ lat: 91, lon: 29 })).toBe(false);
    expect(validLocation({ lat: NaN, lon: 29 })).toBe(false);
    expect(validLocation({ lat: '41', lon: 29 })).toBe(false);
  });
});

describe('hız izi', () => {
  it('saniyelik kovalar, ortalama ve boşluk', () => {
    const hist = new SpeedHistory(5);
    hist.push(1000, 10); hist.push(1500, 30);   // 1. sn ort. 20
    hist.push(2000, 40);                       // 2. sn
    hist.push(4000, 60);                       // 3. sn yok → NaN
    const vals = [0, 1, 2, 3, 4].map((i) => hist.at(i));
    expect(vals.slice(1)).toEqual([20, 40, NaN, 60]);
    expect(hist.max()).toBe(60);
    expect(hist.mean()).toBe(40);
  });
  it('pencere dolunca eskiler düşer; sürüm yalnızca yeni saniyede artar', () => {
    const hist = new SpeedHistory(3);
    hist.push(0, 1);
    const v = hist.version;
    hist.push(200, 1);
    expect(hist.version).toBe(v);
    for (let s = 1; s <= 5; s++) hist.push(s * 1000, s * 10);
    expect([0, 1, 2].map((i) => hist.at(i))).toEqual([30, 40, 50]);
    hist.push(100_000, 7); // uzun boşluk: tampon temizlenir
    expect([0, 1, 2].map((i) => hist.at(i))).toEqual([NaN, NaN, 7]);
  });
});

describe('otomatik tema önceliği', () => {
  const base = { ...DEFAULT_SETTINGS, theme: 'auto' as const };
  const noon = new Date('2026-12-20T12:00:00+03:00');
  const night = new Date('2026-12-20T21:00:00+03:00');
  it('elle seçim > ünite gece sinyali > güneş', () => {
    expect(isNight(base, noon)).toBe(false);
    expect(isNight(base, night)).toBe(true);
    expect(isNight(base, noon, true)).toBe(true);
    expect(isNight(base, night, false)).toBe(false);
    expect(isNight({ ...base, theme: 'day' }, night, true)).toBe(false);
  });
  it('bozuk kayıtlı konum varsayılana döner', () => {
    const kv = new MemoryStore();
    kv.set('settings', { location: { lat: 'x' } });
    expect(loadSettings(kv).location).toEqual(DEFAULT_LOCATION);
  });
});
