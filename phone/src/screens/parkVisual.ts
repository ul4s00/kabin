/**
 * Park yeri için harita döşemesiz yön/uzaklık görseli (SVG). Merkezde telefon,
 * araç kuzeye göre yönünde ve uzaklığın logaritmik ölçeğinde. Kuzey yukarıda.
 */
import { bearingDeg, distanceM, type LatLon } from '../geo';

const NS = 'http://www.w3.org/2000/svg';
const R_MIN = 34;
const R_MAX = 112;
const D_NEAR = 25;
const D_FAR = 5000;

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** Uzaklığı halka yarıçapına çevirir (25 m → iç halka, 5 km → dış halka). */
export function radiusFor(d: number): number {
  const t = Math.log10(Math.max(D_NEAR, Math.min(D_FAR, d)) / D_NEAR) / Math.log10(D_FAR / D_NEAR);
  return R_MIN + t * (R_MAX - R_MIN);
}

function carMarker(x: number, y: number): SVGGElement {
  const g = el('g', { class: 'pv-car', transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
  g.append(el('circle', { r: 17, class: 'pv-car-bg' }));
  const t = el('text', { class: 'pv-car-p', 'text-anchor': 'middle', 'dominant-baseline': 'central', y: 1 });
  t.textContent = 'P';
  g.append(t);
  return g;
}

export function parkVisual(car: LatLon, phone: LatLon | null, accuracyM: number | null): SVGSVGElement {
  const svg = el('svg', { viewBox: '-140 -140 280 280', class: 'pv', role: 'img' });
  const rings = el('g', { class: 'pv-rings' });
  for (const r of [R_MIN, (R_MIN + R_MAX) / 2, R_MAX]) rings.append(el('circle', { r }));
  svg.append(rings);
  // Kuzey işareti
  svg.append(el('path', { d: `M0 ${-R_MAX - 14} l-5 9 h10 z`, class: 'pv-north' }));
  const n = el('text', { x: 0, y: -R_MAX - 20, class: 'pv-n', 'text-anchor': 'middle' });
  n.textContent = 'K';
  svg.append(n);

  if (!phone) {
    svg.setAttribute('aria-label', 'Park konumu. Telefon konumu bilinmiyor.');
    const acc = Math.min(R_MAX, 18 + (accuracyM ?? 10));
    svg.append(el('circle', { r: acc, class: 'pv-acc' }), el('circle', { r: acc, class: 'pv-pulse' }));
    svg.append(carMarker(0, 0));
    return svg;
  }

  const d = distanceM(phone, car);
  const b = bearingDeg(phone, car);
  const r = radiusFor(d);
  const a = ((b - 90) * Math.PI) / 180;
  const x = Math.cos(a) * r;
  const y = Math.sin(a) * r;
  svg.setAttribute('aria-label', `Araç ${Math.round(d)} metre uzakta, ${Math.round(b)} derece yönünde.`);
  svg.append(
    el('line', { x1: 0, y1: 0, x2: x.toFixed(1), y2: y.toFixed(1), class: 'pv-line' }),
    el('circle', { r: 16, class: 'pv-me-halo' }),
    el('circle', { r: 7, class: 'pv-me' }),
    carMarker(x, y),
  );
  return svg;
}
