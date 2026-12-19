import { VEHICLE } from '../../core/config';
import type { SensorKey } from '../../core/types';
import { CarView, type CarLabel } from '../car3d/CarView';
import { h, setAttr, setText } from '../dom';
import { f0, f1, f2 } from '../format';
import { carPalette, gaugeColors } from '../palette';
import { Gauge } from '../widgets/Gauge';
import { batteryState, coolantState } from '../widgets/homeWidgets';
import type { ScreenFactory } from './types';

interface Row { key: SensorKey | 'boost' | 'fuel'; label: string; unit: string; fmt: (v: number | null) => string }

const ROWS: Row[] = [
  { key: 'coolantC', label: 'Motor suyu', unit: '°C', fmt: f0 },
  { key: 'intakeC', label: 'Emme havası', unit: '°C', fmt: f0 },
  { key: 'batteryV', label: 'Akü', unit: 'V', fmt: f2 },
  { key: 'engineLoadPct', label: 'Motor yükü', unit: '%', fmt: f0 },
  { key: 'mafGs', label: 'Hava akışı', unit: 'g/s', fmt: f1 },
  { key: 'boost', label: 'Turbo basıncı', unit: 'bar', fmt: f2 },
  { key: 'fuel', label: 'Yakıt debisi', unit: 'L/sa', fmt: f1 },
  { key: 'fuelRateLh', label: 'ECU yakıt (PID 5E)', unit: 'L/sa', fmt: f1 },
];

/** Etkileşimli 3B araç + göstergeler + tüm sensörler (desteklenmeyen "—"). */
export const vehicleScreen: ScreenFactory = (app) => {
  const view = new CarView(carPalette(app), { labels: true, zoom: 0.78 });
  view.autoRotate = !app.settings.reduceMotion;
  const rpm = new Gauge({ min: 0, max: VEHICLE.maxRpm, redFrom: VEHICLE.redlineRpm, label: 'Devir', unit: 'd/dk', format: (v) => f0(v === null ? null : Math.round(v / 10) * 10) }, gaugeColors());
  const speed = new Gauge({ min: 0, max: 200, label: 'Hız', unit: 'km/s', format: (v) => f0(v) }, gaugeColors());
  const supported = new Set(app.source.supportedSensors());
  const cells = new Map<Row['key'], HTMLElement>();
  const grid = h('div', { class: 'sensor-grid' }, ...ROWS.map((r) => {
    const v = h('strong');
    cells.set(r.key, v);
    const unsupported = r.key !== 'boost' && r.key !== 'fuel' && !supported.has(r.key);
    return h('div', { class: 'sensor', attrs: { 'data-unsupported': String(unsupported) } },
      h('span', { class: 'lbl', text: r.label }), v, h('span', { class: 'unit', text: unsupported ? 'desteklenmiyor' : r.unit }));
  }));

  const el = h('div', { class: 'screen vehicle' },
    h('div', { class: 'veh-3d card' }, view.canvas, h('div', { class: 'hint', text: 'Döndürmek için sürükle · sıfırlamak için çift dokun' })),
    h('div', { class: 'veh-side' },
      h('div', { class: 'gauges card' }, rpm.canvas, speed.canvas),
      h('div', { class: 'card' }, h('h3', { class: 'card-title', text: `${VEHICLE.name} · canlı veri` }), grid)));

  const render = () => {
    const s = app.latest;
    rpm.set(s?.rpm ?? null);
    speed.set(s?.speedKmh ?? null);
    const values: Record<Row['key'], number | null> = {
      ...(s ?? { speedKmh: null, rpm: null, coolantC: null, intakeC: null, batteryV: null, engineLoadPct: null, throttlePct: null, mafGs: null, mapKpa: null, fuelRateLh: null }),
      boost: s?.mapKpa != null ? Math.max(0, (s.mapKpa - 101) / 100) : null,
      fuel: app.tripStats?.instLh ?? null,
    };
    for (const r of ROWS) setText(cells.get(r.key)!, r.fmt(values[r.key] ?? null));
    const running = (s?.rpm ?? 0) > 300;
    const labels: CarLabel[] = [
      { id: 'engine', title: 'Motor suyu', value: s?.coolantC != null ? `${f0(s.coolantC)} °C` : '—', state: coolantState(s?.coolantC ?? null) },
      { id: 'battery', title: 'Akü', value: s?.batteryV != null ? `${f1(s.batteryV)} V` : '—', state: batteryState(s?.batteryV ?? null, running) },
      { id: 'turbo', title: 'Turbo', value: values.boost !== null ? `${f2(values.boost)} bar` : '—', state: values.boost === null ? 'off' : 'ok' },
      { id: 'fuel', title: 'Tüketim', value: app.tripStats?.instL100 != null ? `${f1(app.tripStats.instL100)} L/100` : `${f1(app.tripStats?.instLh ?? null)} L/sa`, state: app.tripStats ? 'ok' : 'off' },
    ];
    view.setLabels(labels);
    setAttr(el, 'data-connected', String(app.conn.state === 'connected'));
  };
  render();

  return {
    el,
    update(kind) {
      if (kind === 'settings') {
        view.setPalette(carPalette(app)); view.autoRotate = !app.settings.reduceMotion;
        rpm.setColors(gaugeColors()); speed.setColors(gaugeColors());
      }
      render();
    },
    destroy() { view.destroy(); rpm.destroy(); speed.destroy(); },
  };
};
