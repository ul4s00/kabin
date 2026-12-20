/**
 * Gün doğumu / batımı (NOAA basit formülü). Saf fonksiyonlar; DOM yok.
 * Doğruluk orta enlemlerde ±2 dk civarı; tema seçimi için fazlasıyla yeterli.
 * Kaynak: NOAA Global Monitoring Division, "General Solar Position Calculations".
 */

export interface GeoPoint { lat: number; lon: number }

export interface SunTimes {
  /** ms epoch (UTC). Kutup gündüzü/gecesinde null. */
  sunrise: number | null;
  sunset: number | null;
  /** Güneş gün boyu batmıyorsa 'day', hiç doğmuyorsa 'night', normal günde null. */
  polar: 'day' | 'night' | null;
}

/** Varsayılan konum: İstanbul */
export const DEFAULT_LOCATION: GeoPoint = { lat: 41.01, lon: 28.98 };

const DAY_MS = 86_400_000;
const ZENITH_DEG = 90.833; // atmosferik kırılma + güneş yarıçapı
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

function isLeap(y: number): boolean { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

/** Verilen UTC gününün (00:00) ms değeri için güneş saatleri. */
function sunTimesForUtcDay(dayStartUtc: number, p: GeoPoint): SunTimes {
  const d = new Date(dayStartUtc);
  const y = d.getUTCFullYear();
  const doy = Math.floor((dayStartUtc - Date.UTC(y, 0, 1)) / DAY_MS) + 1;
  const daysInYear = isLeap(y) ? 366 : 365;
  // Kesirli yıl (radyan), yerel öğlen civarında
  const g = ((2 * Math.PI) / daysInYear) * (doy - 1 - p.lon / 15 / 24);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const latR = rad(p.lat);
  const cosHa = Math.cos(rad(ZENITH_DEG)) / (Math.cos(latR) * Math.cos(decl)) - Math.tan(latR) * Math.tan(decl);
  if (cosHa < -1) return { sunrise: null, sunset: null, polar: 'day' };
  if (cosHa > 1) return { sunrise: null, sunset: null, polar: 'night' };
  const haDeg = deg(Math.acos(cosHa));
  const riseMin = 720 - 4 * (p.lon + haDeg) - eqTime;
  const setMin = 720 - 4 * (p.lon - haDeg) - eqTime;
  return { sunrise: dayStartUtc + riseMin * 60_000, sunset: dayStartUtc + setMin * 60_000, polar: null };
}

/**
 * `at` anını içeren yerel güneş gününün doğum/batım saatleri. Gün, boylama göre
 * yaklaşık yerel takvim gününe hizalanır (saat dilimi bilgisi gerekmez).
 */
export function sunTimes(at: number, p: GeoPoint): SunTimes {
  const localShiftMs = (p.lon / 15) * 3_600_000;
  const localDay = Math.floor((at + localShiftMs) / DAY_MS) * DAY_MS;
  return sunTimesForUtcDay(localDay, p);
}

/** Güneş ufkun üstünde mi? (gündüz teması) */
export function isDaylight(at: number, p: GeoPoint): boolean {
  const t = sunTimes(at, p);
  if (t.polar) return t.polar === 'day';
  return at >= (t.sunrise as number) && at < (t.sunset as number);
}

/** Enlem/boylam geçerli mi? */
export function validLocation(p: { lat: unknown; lon: unknown }): p is GeoPoint {
  return typeof p.lat === 'number' && typeof p.lon === 'number' && isFinite(p.lat) && isFinite(p.lon)
    && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}
