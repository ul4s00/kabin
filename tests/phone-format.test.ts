import { describe, expect, it } from 'vitest';
import { daysLeftText, distanceText, durationParts, durationText, kmLeftText, relativeTime } from '../phone/src/format';
import { appleMapsUrl, bearingDeg, compassName, distanceM, googleMapsUrl } from '../phone/src/geo';
import { tripTotals } from '../phone/src/screens/trips';
import { radiusFor } from '../phone/src/screens/parkVisual';
import type { TripRecord } from '../src/core/trip/TripComputer';

const MIN = 60_000;
const now = new Date(2026, 11, 20, 15, 0).getTime();

describe('telefon biçimlendirme', () => {
  it('göreli zaman', () => {
    expect(relativeTime(now - 20_000, now)).toBe('az önce');
    expect(relativeTime(now - 12 * MIN, now)).toBe('12 dk önce');
    expect(relativeTime(now - 180 * MIN, now)).toBe('3 sa önce');
    expect(relativeTime(new Date(2026, 11, 19, 18, 40).getTime(), now)).toBe('dün 18:40');
    expect(relativeTime(new Date(2026, 11, 12, 9, 5).getTime(), now)).toMatch(/^12 Ara 09:05$/);
  });

  it('uzaklık ve süre', () => {
    expect(distanceText(43)).toBe('40 m');
    expect(distanceText(1234)).toBe('1,2 km');
    expect(distanceText(18_400)).toBe('18 km');
    expect(distanceText(null)).toBe('—');
    expect(durationText(45 * 60)).toBe('45 dk');
    expect(durationText(65 * 60)).toBe('1 sa 05 dk');
    expect(durationParts(27 * 60)).toEqual(['27', 'dk']);
    expect(durationParts(536 * 60)).toEqual(['8:56', 'sa']);
  });

  it('bakım için kalan', () => {
    expect(kmLeftText(1200)).toBe('1.200 km kaldı');
    expect(kmLeftText(-600)).toBe('600 km geçti');
    expect(daysLeftText(12)).toBe('12 gün kaldı');
    expect(daysLeftText(-16)).toBe('16 gün geçti');
    expect(daysLeftText(95)).toBe('3 ay kaldı');
  });
});

describe('konum', () => {
  const a = { lat: 41, lon: 29 };
  it('uzaklık ve yön', () => {
    expect(distanceM(a, { lat: 41.01, lon: 29 })).toBeCloseTo(1112, -1);
    expect(bearingDeg(a, { lat: 41.01, lon: 29 })).toBeCloseTo(0, 1);
    expect(bearingDeg(a, { lat: 41, lon: 29.01 })).toBeCloseTo(90, 0);
    expect(compassName(135)).toBe('güneydoğu');
    expect(compassName(350)).toBe('kuzey');
  });
  it('harita bağlantıları', () => {
    expect(appleMapsUrl({ lat: 40.98862, lon: 29.02705 })).toBe('https://maps.apple.com/?daddr=40.988620,29.027050&dirflg=w');
    expect(googleMapsUrl({ lat: 41, lon: 29 })).toContain('destination=41.000000,29.000000');
  });
  it('görsel ölçeği: yakın iç halka, uzak dış halka, monoton', () => {
    expect(radiusFor(5)).toBe(radiusFor(25));
    expect(radiusFor(100)).toBeLessThan(radiusFor(1000));
    expect(radiusFor(1e6)).toBe(radiusFor(5000));
  });
});

describe('yolculuk toplamları', () => {
  const trip = (distanceKm: number, fuelL: number, avg: number | null): TripRecord => ({
    id: String(distanceKm), origin: 'real', startedAt: 0, endedAt: 1, durationS: 600, movingS: 500, idleS: 100,
    distanceKm, fuelL, maxKmh: 90, avgKmh: 40, avgL100: avg, fuelMethod: avg === null ? 'none' : 'pid', maxCoolantC: 90,
  });
  it('ortalama yalnızca ölçülen yolculuklardan, mesafe ağırlıklı', () => {
    const t = tripTotals([trip(10, 0.5, 5), trip(30, 2.1, 7), trip(20, 0, null)]);
    expect(t.count).toBe(3);
    expect(t.distanceKm).toBe(60);
    expect(t.avgL100).toBeCloseTo(6.5, 5);
  });
  it('boş liste', () => {
    expect(tripTotals([]).avgL100).toBeNull();
  });
});
