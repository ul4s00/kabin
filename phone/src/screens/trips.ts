/** Yolculuklar: toplamlar, son 14 yolculuğun tüketim grafiği, güne göre gruplu liste. */
import type { TripRecord } from '../../../src/core/trip/TripComputer';
import { f0, f1 } from '../../../src/ui/format';
import type { Ctx } from '../context';
import { dayLabel, durationParts, durationText, hhmm } from '../format';
import { card, empty, h, pageHead, sectionTitle } from '../ui';
import { sectionGate } from './common';
import { CHART_TRIPS, tripChart } from './tripChart';

export interface TripTotals {
  count: number;
  distanceKm: number;
  durationS: number;
  fuelL: number;
  /** Yalnızca tüketimi ölçülen yolculuklardan, mesafe ağırlıklı */
  avgL100: number | null;
}

export function tripTotals(trips: readonly TripRecord[]): TripTotals {
  let distanceKm = 0; let durationS = 0; let fuelL = 0; let measuredKm = 0; let measuredL = 0;
  for (const t of trips) {
    distanceKm += t.distanceKm; durationS += t.durationS; fuelL += t.fuelL;
    if (t.avgL100 !== null) { measuredKm += t.distanceKm; measuredL += t.fuelL; }
  }
  return { count: trips.length, distanceKm, durationS, fuelL, avgL100: measuredKm >= 0.1 ? (measuredL / measuredKm) * 100 : null };
}

function stat(label: string, value: string, unit: string): HTMLElement {
  return h('div', { class: 'stat' }, h('span', { class: 'lbl', text: label }),
    h('div', {}, h('span', { class: 'num', text: value }), h('span', { class: 'u', text: unit })));
}

function tripRow(t: TripRecord): HTMLElement {
  const parts = [durationText(t.durationS)];
  if (t.avgKmh !== null) parts.push(`${f0(t.avgKmh)} km/s`);
  parts.push(t.avgL100 !== null ? `${f1(t.avgL100)} L/100` : 'tüketim yok');
  return h('li', { class: 'row trip' },
    h('div', { class: 'row-main' },
      h('div', { class: 'trip-time', text: `${hhmm(t.startedAt)} – ${hhmm(t.endedAt)}` }),
      h('div', { class: 'muted small', text: parts.join(' · ') })),
    h('div', { class: 'trip-km' }, h('span', { class: 'num', text: f1(t.distanceKm) }), h('span', { class: 'u', text: 'km' })));
}

function grouped(trips: readonly TripRecord[], now: number): HTMLElement {
  const wrap = h('div', { class: 'groups' });
  let label = '';
  let ul: HTMLUListElement | null = null;
  for (const t of trips) {
    const l = dayLabel(t.startedAt, now);
    if (l !== label || !ul) {
      label = l;
      ul = h('ul', { class: 'rows' });
      wrap.append(h('h3', { class: 'group-h', text: l }), ul);
    }
    ul.append(tripRow(t));
  }
  return wrap;
}

export function renderTrips(ctx: Ctx): HTMLElement {
  const root = h('div', { class: 'screen trips' });
  const gate = sectionGate(ctx, ctx.state.trips);
  const trips = ctx.state.trips.value?.data ?? [];
  root.append(pageHead('Yolculuklar', trips.length ? `Son ${trips.length} yolculuk` : null));
  if (gate) { root.append(gate); return root; }
  if (trips.length === 0) {
    root.append(card('', empty('route', 'Henüz yolculuk yok', 'Kafa ünitesi yolculukları sunucuya eşitlediğinde burada listelenir.')));
    return root;
  }
  const tot = tripTotals(trips);
  const [dur, durU] = durationParts(tot.durationS);
  root.append(
    card('totals', h('div', { class: 'grid2 tight' },
      stat('Toplam mesafe', f0(tot.distanceKm), 'km'),
      stat('Sürüş süresi', dur, durU),
      stat('Yakıt', f1(tot.fuelL), 'L'),
      stat('Ortalama', f1(tot.avgL100), 'L/100'))),
    card('chart-card', sectionTitle('Tüketim', h('span', { class: 'muted small', text: `son ${Math.min(CHART_TRIPS, trips.length)} yolculuk · L/100 km` })),
      tripChart(trips, tripTotals(trips.slice(0, CHART_TRIPS)).avgL100)),
    card('list-card', sectionTitle('Tüm yolculuklar'), grouped(trips, ctx.now)),
  );
  return root;
}
