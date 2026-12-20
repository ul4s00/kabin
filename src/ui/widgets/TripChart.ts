import type { TripRecord } from '../../core/trip/TripComputer';
import { h, setText } from '../dom';
import { f1 } from '../format';

export const CHART_TRIPS = 14;
/** Değer etiketleri çubuğun üstüne sığsın diye ölçek payı */
const HEADROOM = 1.28;

const dayMonth = (ms: number) => new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

/**
 * Son 14 yolculuğun ortalama tüketimi (L/100): sade HTML çubuklar, değer
 * etiketi çubuğun üstünde, kesikli ortalama çizgisi. En yeni yolculuk vurgulu.
 * Yalnızca yolculuk listesi değişince yeniden kurulur.
 */
export function tripChart(): { el: HTMLElement; render(trips: readonly TripRecord[]): void } {
  const range = h('span', { class: 'muted small' });
  const plot = h('div', { class: 'tc' });
  const avgLine = h('div', { class: 'tc-avg' });
  const avgLabel = h('span');
  avgLine.append(avgLabel);
  const layer = h('div', { class: 'tc-layer', attrs: { 'aria-hidden': 'true' } }, avgLine);
  const empty = h('div', { class: 'empty small', text: 'Tüketimi ölçülen yolculuk olunca grafik burada görünür.' });
  const el = h('section', { class: 'card trip-chart' },
    h('div', { class: 'tc-head' }, h('h3', { class: 'card-title', text: 'Tüketim · son yolculuklar' }), range),
    h('div', { class: 'tc-wrap' }, plot, layer), empty);
  let key = '';

  function render(trips: readonly TripRecord[]): void {
    const last = trips.slice(0, CHART_TRIPS).reverse(); // eskiden yeniye
    const k = last.map((t) => `${t.id}:${t.avgL100 ?? ''}`).join('|');
    if (k === key) return;
    key = k;
    const values = last.map((t) => t.avgL100).filter((v): v is number => v !== null && isFinite(v));
    el.dataset.empty = String(values.length === 0);
    if (!values.length) { plot.replaceChildren(); setText(range, ''); return; }
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    const top = Math.max(...values) * HEADROOM;
    plot.style.gridTemplateColumns = `repeat(${CHART_TRIPS}, minmax(0, 1fr))`;
    // Az yolculuk varsa çubuklar sağa (en yeni tarafa) yaslanır
    const blanks = Array.from({ length: CHART_TRIPS - last.length }, () => h('div', { class: 'tc-col blank' }, h('div', { class: 'tc-cell' }), h('span', { class: 'tc-date' })));
    plot.replaceChildren(...blanks, ...last.map((t, i) => {
      const v = t.avgL100;
      const pct = v === null ? 0 : (v / top) * 100;
      const bar = h('div', { class: 'tc-bar', attrs: { style: `height:${pct.toFixed(1)}%` } });
      const val = h('span', { class: 'tc-val', text: v === null ? '—' : f1(v), attrs: { style: `bottom:${pct.toFixed(1)}%` } });
      return h('div', { class: `tc-col${i === last.length - 1 ? ' latest' : ''}`, attrs: { title: `${dayMonth(t.startedAt)} · ${f1(t.distanceKm)} km · ${v === null ? '—' : f1(v)} L/100` } },
        h('div', { class: 'tc-cell' }, bar, val), h('span', { class: 'tc-date', text: String(new Date(t.startedAt).getDate()) }));
    }));
    avgLine.style.bottom = `${((avg / top) * 100).toFixed(1)}%`;
    setText(avgLabel, `ort. ${f1(avg)}`);
    setText(range, `${dayMonth(last[0].startedAt)} – ${dayMonth(last[last.length - 1].startedAt)} · L/100 km`);
  }

  return { el, render };
}
