/**
 * Son yolculukların ortalama tüketimi (L/100 km): sade HTML çubuk grafik.
 * Tek seri, tek renk; ortalama çizgisi doğrudan etiketli. Bir çubuğa dokununca
 * alt satırda o yolculuğun değeri yazar (fareyle üzerine gelmeye dayanmaz).
 */
import type { TripRecord } from '../../../src/core/trip/TripComputer';
import { f1 } from '../../../src/ui/format';
import { dayShort, dayTime } from '../format';
import { h } from '../ui';

export const CHART_TRIPS = 14;

let selectedId: string | null = null;

function niceMax(x: number): number {
  return Math.max(2, Math.ceil(x / 2) * 2);
}

function caption(t: TripRecord): string {
  const v = t.avgL100 === null ? 'tüketim yok' : `${f1(t.avgL100)} L/100`;
  return `${dayTime(t.startedAt)} · ${f1(t.distanceKm)} km · ${v}`;
}

/** `trips` yeniden eskiye sıralı gelir; grafik soldan sağa eskiden yeniye çizer. */
export function tripChart(trips: readonly TripRecord[], avgL100: number | null): HTMLElement {
  const list = trips.slice(0, CHART_TRIPS).reverse();
  const values = list.map((t) => t.avgL100).filter((v): v is number => v !== null);
  const max = niceMax(Math.max(avgL100 ?? 0, ...values));
  const sel = list.find((t) => t.id === selectedId) ?? list[list.length - 1] ?? null;

  const cap = h('p', { class: 'chart-cap', attrs: { 'aria-live': 'polite' }, text: sel ? caption(sel) : '' });
  const plot = h('div', { class: 'chart-plot', attrs: { role: 'list', 'aria-label': 'Yolculuk başına ortalama tüketim' } });
  for (const t of list) {
    const pct = t.avgL100 === null ? 0 : (t.avgL100 / max) * 100;
    const col = h('button', {
      class: `bar-col${t === sel ? ' sel' : ''}${t.avgL100 === null ? ' na' : ''}`,
      attrs: { type: 'button', role: 'listitem', 'aria-label': caption(t) },
      on: {
        click: () => {
          selectedId = t.id;
          for (const c of plot.querySelectorAll('.bar-col')) c.classList.remove('sel');
          col.classList.add('sel');
          cap.textContent = caption(t);
        },
      },
    }, h('span', { class: 'bar', attrs: { style: `height:${t.avgL100 === null ? 3 : Math.max(3, pct)}%` } }));
    plot.append(col);
  }
  if (avgL100 !== null) {
    const top = 100 - (avgL100 / max) * 100;
    plot.append(h('div', { class: 'avg-line', attrs: { style: `top:${top}%`, 'aria-hidden': 'true' } }));
  }
  const first = list[0];
  const last = list[list.length - 1];
  return h('div', { class: 'chart' },
    h('div', { class: 'chart-body' },
      h('div', { class: 'chart-y', attrs: { 'aria-hidden': 'true' } }, h('span', { text: String(max) }), h('span', { text: String(max / 2) }), h('span', { text: '0' })),
      plot),
    h('div', { class: 'chart-x', attrs: { 'aria-hidden': 'true' } },
      h('span', { text: first ? dayShort(first.startedAt) : '' }),
      h('span', { text: last ? 'son' : '' })),
    h('div', { class: 'chart-foot' },
      cap,
      avgL100 !== null ? h('span', { class: 'legend' }, h('i', { attrs: { 'aria-hidden': 'true' } }), h('span', { text: `ortalama ${f1(avgL100)}` })) : null));
}
