/** Konum hesapları ve harita bağlantıları (dış harita döşemesi kullanılmaz). */
const EARTH_R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export interface LatLon { lat: number; lon: number }

/** İki nokta arası büyük daire uzaklığı (metre). */
export function distanceM(a: LatLon, b: LatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** a'dan b'ye ilk yön (derece, kuzeyden saat yönünde 0–360). */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const DIRS = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'] as const;

/** 8 yönlü Türkçe yön adı. */
export function compassName(deg: number): string {
  const i = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return DIRS[i] ?? DIRS[0];
}

export function appleMapsUrl(p: LatLon): string {
  return `https://maps.apple.com/?daddr=${p.lat.toFixed(6)},${p.lon.toFixed(6)}&dirflg=w`;
}

export function googleMapsUrl(p: LatLon): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lon.toFixed(6)}&travelmode=walking`;
}

/** "41,02341° K · 29,02677° D" */
export function coordsText(p: LatLon): string {
  const nf = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 5, maximumFractionDigits: 5 });
  return `${nf.format(Math.abs(p.lat))}° ${p.lat >= 0 ? 'K' : 'G'} · ${nf.format(Math.abs(p.lon))}° ${p.lon >= 0 ? 'D' : 'B'}`;
}
