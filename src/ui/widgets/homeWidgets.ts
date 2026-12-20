import { ALERTS } from '../../core/config';
import { CarView } from '../car3d/CarView';
import { button, h, icon, setAttr, setText } from '../dom';
import { duration, f0, f1 } from '../format';
import type { ChangeKind, KabinApp } from '../KabinApp';
import { carPalette } from '../palette';
import type { Shell } from '../Shell';
import type { WidgetId } from '../settings';
import { VEHICLE } from '../../core/config';
import { SpeedTrace } from './SpeedTrace';

export interface Widget {
  id: WidgetId;
  el: HTMLElement;
  size: 'tall' | 'wide' | 'small';
  update(kind: ChangeKind): void;
  destroy(): void;
}

type State = 'ok' | 'warn' | 'critical' | 'off';

function card(id: WidgetId, title: string, ...children: Node[]): HTMLElement {
  return h('section', { class: `card w-${id}`, attrs: { 'data-widget': id } }, h('h3', { class: 'card-title', text: title }), ...children);
}

export function coolantState(c: number | null): State {
  if (c === null) return 'off';
  if (c >= ALERTS.coolantHighC) return 'critical';
  if (c < ALERTS.coolantColdC) return 'warn';
  return 'ok';
}

export function batteryState(v: number | null, running: boolean): State {
  if (v === null) return 'off';
  if (v > ALERTS.batteryHighV) return 'warn';
  if (running ? v < ALERTS.batteryChargeLowV : v < ALERTS.batteryLowV) return 'warn';
  return 'ok';
}

function driveWidget(app: KabinApp): Widget {
  const speed = h('div', { class: 'big-num' });
  const rpmFill = h('div', { class: 'bar-fill' });
  const rpmText = h('span');
  const inst = h('strong'); const instUnit = h('span', { class: 'unit' });
  const dist = h('strong'); const time = h('strong');
  const trace = new SpeedTrace(app.speedTrace);
  const traceMax = h('span');
  const el = card('drive', 'Sürüş',
    h('div', { class: 'trace' }, h('div', { class: 'trace-head' }, h('span', { text: 'Hız · son 60 sn' }), traceMax), h('div', { class: 'trace-box' }, trace.canvas)),
    h('div', { class: 'speed' }, speed, h('span', { class: 'unit', text: 'km/s' })),
    h('div', { class: 'bar', attrs: { 'aria-hidden': 'true' } }, rpmFill),
    h('div', { class: 'bar-label' }, h('span', { text: 'Devir' }), rpmText),
    h('div', { class: 'stats3' },
      h('div', {}, h('span', { class: 'lbl', text: 'Anlık' }), inst, instUnit),
      h('div', {}, h('span', { class: 'lbl', text: 'Yolculuk' }), dist, h('span', { class: 'unit', text: 'km' })),
      h('div', {}, h('span', { class: 'lbl', text: 'Süre' }), time)));
  return {
    id: 'drive', el, size: 'tall', destroy: () => trace.destroy(),
    update(kind) {
      if (kind === 'settings') trace.readColors();
      trace.update();
      setText(traceMax, `en yüksek ${f0(app.speedTrace.max())} km/s`);
      const s = app.latest, t = app.tripStats;
      setText(speed, f0(s?.speedKmh ?? null));
      const rpm = s?.rpm ?? 0;
      rpmFill.style.transform = `scaleX(${Math.min(1, rpm / VEHICLE.maxRpm)})`;
      setAttr(rpmFill, 'data-red', String(rpm >= VEHICLE.redlineRpm));
      setText(rpmText, f0(s?.rpm ?? null));
      if (t?.instL100 != null) { setText(inst, f1(t.instL100)); setText(instUnit, 'L/100'); }
      else { setText(inst, f1(t?.instLh ?? null)); setText(instUnit, 'L/sa'); }
      setText(dist, f1(t?.distanceKm ?? null));
      setText(time, t ? duration(t.durationS) : '—');
    },
  };
}

function carWidget(app: KabinApp, shell: Shell): Widget {
  const view = new CarView(carPalette(app), { interactive: false, zoom: 0.95 });
  view.autoRotate = !app.settings.reduceMotion;
  const note = h('div', { class: 'car-note' });
  const el = card('car', 'Araç', view.canvas, note);
  el.classList.add('clickable');
  el.addEventListener('click', () => shell.go('vehicle'));
  return {
    id: 'car', el, size: 'wide', destroy: () => view.destroy(),
    update(kind) {
      if (kind === 'settings') { view.setPalette(carPalette(app)); view.autoRotate = !app.settings.reduceMotion; }
      const n = app.alerts.length;
      setText(note, n ? `${n} uyarı` : app.conn.state === 'connected' ? 'Okunan değerler normal' : 'Bağlantı bekleniyor');
      setAttr(note, 'data-state', n ? 'warn' : 'ok');
    },
  };
}

function mediaWidget(app: KabinApp): Widget {
  const title = h('div', { class: 'media-title' });
  const artist = h('div', { class: 'media-artist' });
  const source = h('div', { class: 'media-source' });
  const fill = h('div', { class: 'bar-fill' });
  const play = button('', () => app.bridge.mediaCommand(app.bridge.media()?.playing ? 'pause' : 'play'), { icon: 'play', cls: 'icon-btn primary', title: 'Çal / duraklat' });
  const el = card('media', 'Medya',
    h('div', { class: 'media-head' }, h('div', { class: 'media-art', attrs: { 'aria-hidden': 'true' } }, icon('music')), h('div', { class: 'media-meta' }, source, title, artist)),
    h('div', { class: 'bar thin' }, fill),
    h('div', { class: 'media-ctrl' },
      button('', () => app.bridge.mediaCommand('previous'), { icon: 'prev', cls: 'icon-btn', title: 'Önceki' }),
      play,
      button('', () => app.bridge.mediaCommand('next'), { icon: 'next', cls: 'icon-btn', title: 'Sonraki' })));
  const render = () => {
    const m = app.bridge.media();
    setText(title, m?.title ?? 'Çalan bir şey yok');
    setText(artist, m?.artist ?? '');
    setText(source, m?.source ?? '');
    fill.style.transform = `scaleX(${m ? Math.min(1, m.positionS / m.durationS) : 0})`;
    const want = m?.playing ? 'pause' : 'play';
    if (play.dataset.icon !== want) { play.dataset.icon = want; play.replaceChildren(icon(want)); }
  };
  const off = app.bridge.onMedia(render);
  render();
  return { id: 'media', el, size: 'small', update() {}, destroy: off };
}

function navWidget(app: KabinApp): Widget {
  const goPlace = (key: 'home' | 'work', label: string) => () => {
    const dest = app.memory.get(key);
    if (dest) void app.bridge.navigate(dest);
    else app.toast(`${label} adresi kayıtlı değil. Asistana "${key === 'home' ? 'Evim' : 'İşim'} …" de ya da Ayarlar'dan ekle.`, 'warn');
  };
  const el = card('nav', 'Navigasyon',
    h('div', { class: 'nav-grid' },
      button('Eve', goPlace('home', 'Ev'), { icon: 'pin', cls: 'tile' }),
      button('İşe', goPlace('work', 'İş'), { icon: 'work', cls: 'tile' }),
      button('Harita', () => void app.bridge.launchApp('ru.yandex.yandexnavi'), { icon: 'nav', cls: 'tile' })));
  return { id: 'nav', el, size: 'small', update() {}, destroy() {} };
}

function engineWidget(app: KabinApp): Widget {
  const row = (ic: Parameters<typeof icon>[0], label: string) => {
    const v = h('strong'); const r = h('div', { class: 'eng-row' }, icon(ic), h('span', { class: 'lbl', text: label }), v);
    return { r, v };
  };
  const cool = row('thermo', 'Motor suyu');
  const batt = row('battery', 'Akü');
  const boost = row('gauge', 'Turbo');
  const el = card('engine', 'Motor', cool.r, batt.r, boost.r);
  return {
    id: 'engine', el, size: 'small', destroy() {},
    update() {
      const s = app.latest;
      setText(cool.v, s?.coolantC != null ? `${f0(s.coolantC)} °C` : '—');
      setAttr(cool.r, 'data-state', coolantState(s?.coolantC ?? null));
      setText(batt.v, s?.batteryV != null ? `${f1(s.batteryV)} V` : '—');
      setAttr(batt.r, 'data-state', batteryState(s?.batteryV ?? null, (s?.rpm ?? 0) > 300));
      const bar = s?.mapKpa != null ? Math.max(0, (s.mapKpa - 101) / 100) : null;
      setText(boost.v, bar !== null ? `${f1(bar)} bar` : '—');
    },
  };
}

function tripWidget(app: KabinApp): Widget {
  const avg = h('strong'); const spd = h('strong'); const method = h('div', { class: 'muted small' });
  const el = card('trip', 'Yolculuk',
    h('div', { class: 'stats2' },
      h('div', {}, h('span', { class: 'lbl', text: 'Ortalama tüketim' }), avg, h('span', { class: 'unit', text: 'L/100' })),
      h('div', {}, h('span', { class: 'lbl', text: 'Ortalama hız' }), spd, h('span', { class: 'unit', text: 'km/s' }))),
    method);
  return {
    id: 'trip', el, size: 'small', destroy() {},
    update() {
      const t = app.tripStats;
      setText(avg, f1(t?.avgL100 ?? null));
      setText(spd, f0(t?.avgKmh ?? null));
      setText(method, t?.fuelMethod === 'maf-diesel' ? 'Tüketim hava akışından tahmin ediliyor' : t?.fuelMethod === 'pid' ? 'Tüketim ECU’dan okunuyor' : '');
    },
  };
}

export function createWidget(id: WidgetId, app: KabinApp, shell: Shell): Widget {
  switch (id) {
    case 'drive': return driveWidget(app);
    case 'car': return carWidget(app, shell);
    case 'media': return mediaWidget(app);
    case 'nav': return navWidget(app);
    case 'engine': return engineWidget(app);
    case 'trip': return tripWidget(app);
  }
}
