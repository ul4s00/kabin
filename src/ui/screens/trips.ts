import { button, h, setText } from '../dom';
import { dateShort, duration, f0, f1, f2 } from '../format';
import { tripChart } from '../widgets/TripChart';
import type { ScreenFactory } from './types';

const DRIVING_LIST_LIMIT = 3;

/** Canlı yolculuk, geçmiş ve depo doldurma ile yakıt kalibrasyonu. */
export const tripsScreen: ScreenFactory = (app) => {
  const live = {
    dist: h('strong'), time: h('strong'), avgSpd: h('strong'), avgL: h('strong'), fuel: h('strong'), max: h('strong'),
  };
  const stat = (label: string, v: HTMLElement, unit: string) => h('div', { class: 'stat' }, h('span', { class: 'lbl', text: label }), v, h('span', { class: 'unit', text: unit }));
  const list = h('div', { class: 'trip-list' });
  const totals = h('div', { class: 'muted small' });
  const calibInput = h('input', { attrs: { type: 'number', inputmode: 'decimal', min: '1', max: '80', step: '0.1', placeholder: 'Litre', 'aria-label': 'Alınan yakıt (litre)' } });
  const calibInfo = h('div', { class: 'muted small' });
  const chart = tripChart();

  const calibrate = app.parkedOnly(() => {
    const l = parseFloat(calibInput.value.replace(',', '.'));
    if (!(l > 0)) { app.toast('Alınan litreyi gir.', 'warn'); return; }
    const k = app.calibrateFuel(l);
    if (k === null) app.toast('Kalibrasyon için son dolumdan beri en az 1 litre tahmini tüketim gerekli.', 'warn');
    else { app.toast(`Yakıt tahmini kalibre edildi (katsayı ${f2(k)}).`); calibInput.value = ''; }
    renderStatic();
  });

  const el = h('div', { class: 'screen trips' },
    h('section', { class: 'card trip-live' }, h('h3', { class: 'card-title', text: 'Bu yolculuk' }),
      h('div', { class: 'stat-grid' },
        stat('Mesafe', live.dist, 'km'), stat('Süre', live.time, ''), stat('Ortalama hız', live.avgSpd, 'km/s'),
        stat('Ortalama tüketim', live.avgL, 'L/100'), stat('Yakıt', live.fuel, 'L'), stat('En yüksek hız', live.max, 'km/s'))),
    chart.el,
    h('section', { class: 'card trip-history' }, h('h3', { class: 'card-title', text: 'Geçmiş' }), totals, list),
    h('section', { class: 'card trip-calib needs-parked' }, h('h3', { class: 'card-title', text: 'Depo doldurma ile kalibrasyon' }),
      h('p', { class: 'muted small', text: 'Dizel motor yakıt debisini vermiyorsa tüketim hava akışından tahmin edilir. Depoyu her fulleyişte alınan litreyi gir; tahmin gerçeğe yaklaşır.' }),
      h('div', { class: 'row' }, calibInput, button('Kalibre et', calibrate, { cls: 'primary' })), calibInfo));

  function renderStatic(): void {
    const trips = app.trips.list(app.origin);
    chart.render(trips);
    const shown = app.driving ? trips.slice(0, DRIVING_LIST_LIMIT) : trips.slice(0, 30);
    list.replaceChildren(...(shown.length ? shown.map((t) => h('div', { class: 'trip-row' },
      h('span', { class: 'when', text: dateShort(t.startedAt) }),
      h('span', { text: `${f1(t.distanceKm)} km` }),
      h('span', { text: duration(t.durationS) }),
      h('span', { text: t.avgL100 !== null ? `${f1(t.avgL100)} L/100` : '—' }),
      h('span', { class: 'muted', text: t.avgKmh !== null ? `${f0(t.avgKmh)} km/s` : '' }))) : [h('div', { class: 'empty', text: 'Henüz kayıtlı yolculuk yok. Kontak kapanınca yolculuk buraya eklenir.' })]));
    const tot = app.trips.totals(app.origin);
    setText(totals, `${tot.trips} yolculuk · ${f0(tot.km)} km · ${f1(tot.fuelL)} L${app.driving && trips.length > DRIVING_LIST_LIMIT ? ' · sürüşte son 3 gösteriliyor' : ''}`);
    setText(calibInfo, `Şu anki katsayı: ${f2(app.estimator.calibration)} · son dolumdan beri tahmini ${f1(app.data.get('fuel.sinceFillL', 0) + (app.tripStats?.fuelL ?? 0))} L`);
  }

  function renderLive(): void {
    const t = app.tripStats;
    setText(live.dist, f1(t?.distanceKm ?? null));
    setText(live.time, t ? duration(t.durationS) : '—');
    setText(live.avgSpd, f0(t?.avgKmh ?? null));
    setText(live.avgL, f1(t?.avgL100 ?? null));
    setText(live.fuel, f2(t?.fuelL ?? null));
    setText(live.max, f0(t?.maxKmh ?? null));
  }
  renderStatic();
  renderLive();
  let lastStatic = 0;
  return {
    el,
    update(kind) {
      renderLive();
      const now = performance.now();
      if (kind !== 'sample' || now - lastStatic > 5000) { renderStatic(); lastStatic = now; }
    },
    destroy() {},
  };
};
