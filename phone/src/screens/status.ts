/** Durum: son anlık görüntü — bağlantı, motor suyu, akü, uyarılar, arıza kodları, devam eden yolculuk. */
import { ALERTS, VEHICLE } from '../../../src/core/config';
import { describeDtc } from '../../../src/core/dtc/dtcDb';
import type { VehicleSnapshot } from '../../../src/shared/api';
import { f0, f1, f2 } from '../../../src/ui/format';
import type { Ctx } from '../context';
import { durationParts, hhmm, relativeTime } from '../format';
import { icon } from '../icons';
import { badge, card, dot, empty, h, pageHead, sectionTitle, type Tone } from '../ui';
import { sectionGate } from './common';

const LIVE_MS = 2 * 60_000;
const COOLANT_MIN = 30;
const COOLANT_MAX = 120;

function headline(s: VehicleSnapshot): { title: string; sub: string; tone: Tone } {
  if (s.ignitionOn && s.connected) return { title: 'Kontak açık', sub: 'OBD bağlı · canlı veri', tone: 'ok' };
  if (s.ignitionOn) return { title: 'OBD bağlantısı yok', sub: 'Kontak açık ama adaptör yanıt vermiyor', tone: 'warn' };
  return { title: 'Kontak kapalı', sub: s.connected ? 'OBD bağlı' : 'Değerler son okunan değerler', tone: 'muted' };
}

function coolantState(c: number | null): { text: string; tone: Tone } {
  if (c === null) return { text: 'Okunamıyor', tone: 'muted' };
  if (c >= ALERTS.coolantHighC) return { text: 'Yüksek', tone: 'crit' };
  if (c < ALERTS.coolantColdC) return { text: 'Soğuk', tone: 'info' };
  return { text: 'Normal', tone: 'ok' };
}

function batteryState(v: number | null, running: boolean): { text: string; tone: Tone } {
  if (v === null) return { text: 'Okunamıyor', tone: 'muted' };
  if (v >= ALERTS.batteryHighV) return { text: 'Aşırı gerilim', tone: 'crit' };
  if (running) return v >= ALERTS.batteryChargeLowV ? { text: 'Şarj ediliyor', tone: 'ok' } : { text: 'Şarj zayıf', tone: 'warn' };
  if (v >= 12.4) return { text: 'İyi', tone: 'ok' };
  if (v >= ALERTS.batteryLowV) return { text: 'Orta', tone: 'warn' };
  return { text: 'Zayıf', tone: 'crit' };
}

function metric(label: string, ic: Parameters<typeof icon>[0], value: string, unit: string, state: { text: string; tone: Tone }, extra?: HTMLElement): HTMLElement {
  return h('div', { class: 'metric' },
    h('div', { class: 'metric-head' }, icon(ic, 'ico sm'), h('span', { text: label })),
    h('div', { class: 'metric-val' }, h('span', { class: 'num', text: value }), h('span', { class: 'u', text: unit })),
    extra ?? h('div', { class: 'scale blank', attrs: { 'aria-hidden': 'true' } }),
    h('div', { class: `metric-state t-${state.tone}` }, dot(state.tone), h('span', { text: state.text })));
}

function counter(label: string, ic: Parameters<typeof icon>[0], n: number, tone: Tone): HTMLElement {
  return h('div', { class: `counter${n ? '' : ' zero'}` },
    h('span', { class: `counter-ico t-${n ? tone : 'ok'}` }, icon(n ? ic : 'check', 'ico sm')),
    h('span', { class: 'counter-lbl', text: label }),
    h('span', { class: 'num', text: n ? String(n) : 'Yok' }));
}

function coolantBar(c: number | null): HTMLElement {
  const pct = (x: number) => `${Math.max(0, Math.min(100, ((x - COOLANT_MIN) / (COOLANT_MAX - COOLANT_MIN)) * 100))}%`;
  const bar = h('div', { class: 'scale', attrs: { 'aria-hidden': 'true' } },
    h('span', { class: 'scale-mark', attrs: { style: `left:${pct(VEHICLE.thermostatC)}` } }));
  if (c !== null) bar.append(h('span', { class: 'scale-fill', attrs: { style: `width:${pct(c)}` } }));
  return bar;
}

function hero(s: VehicleSnapshot, now: number): HTMLElement {
  const hl = headline(s);
  const live = s.connected && now - s.at < LIVE_MS;
  return card('hero',
    h('div', { class: 'hero-top' },
      h('div', { class: `hero-ico t-${hl.tone}` }, icon('car')),
      h('div', { class: 'hero-text' }, h('h2', { text: hl.title }), h('p', { class: 'muted', text: hl.sub }))),
    h('div', { class: 'hero-fresh' },
      h('div', {}, h('span', { class: 'lbl', text: 'Son veri' }),
        h('div', { class: 'fresh-big' }, live ? h('span', { class: 'live-dot' }) : null, h('span', { text: relativeTime(s.at, now) }))),
      h('div', { class: 'right' }, h('span', { class: 'lbl', text: 'Kilometre' }),
        h('div', { class: 'odo' }, h('span', { class: 'num', text: f0(s.odometerKm) }), h('span', { class: 'u', text: 'km' })))));
}

function tripCard(t: NonNullable<VehicleSnapshot['trip']>): HTMLElement {
  const stat = (label: string, v: string, u: string) => h('div', { class: 'stat' },
    h('span', { class: 'lbl', text: label }), h('div', {}, h('span', { class: 'num', text: v }), h('span', { class: 'u', text: u })));
  return card('trip-live',
    sectionTitle('Devam eden yolculuk', h('span', { class: 'muted small', text: `${hhmm(t.startedAt)}’den beri` })),
    h('div', { class: 'stats3' },
      stat('Mesafe', f1(t.distanceKm), 'km'),
      stat('Süre', ...durationParts(t.durationS)),
      stat('Ortalama', f1(t.avgL100), 'L/100')));
}

function alertsCard(s: VehicleSnapshot): HTMLElement | null {
  if (s.alerts.length === 0) return null;
  const tone = (k: string): Tone => (k === 'critical' ? 'crit' : k === 'warn' ? 'warn' : 'info');
  return card('list-card', sectionTitle('Uyarılar'),
    h('ul', { class: 'rows' }, ...s.alerts.map((a) =>
      h('li', { class: 'row' }, h('span', { class: `row-ico t-${tone(a.kind)}` }, icon('warn')), h('span', { class: 'row-main', text: a.text })))));
}

function dtcCard(s: VehicleSnapshot): HTMLElement | null {
  if (s.dtcs.length === 0) return null;
  const sev: Record<string, { t: string; tone: Tone }> = { critical: { t: 'Ciddi', tone: 'crit' }, warn: { t: 'Dikkat', tone: 'warn' }, info: { t: 'Bilgi', tone: 'info' } };
  return card('list-card', sectionTitle('Arıza kodları'),
    h('ul', { class: 'rows' }, ...s.dtcs.map((code) => {
      const d = describeDtc(code);
      const sv = sev[d.severity] ?? { t: 'Dikkat', tone: 'warn' as Tone };
      return h('li', { class: 'row dtc' },
        h('span', { class: 'code', text: d.code }),
        h('div', { class: 'row-main' }, h('div', { text: d.title }), h('div', { class: 'muted small', text: d.system })),
        badge(sv.t, sv.tone));
    })),
    h('p', { class: 'muted small note', text: 'Kodlar yalnızca okunur. Silme işlemi Kabin’de yoktur; serviste yapılır.' }));
}

export function renderStatus(ctx: Ctx): HTMLElement {
  const root = h('div', { class: 'screen status' }, pageHead('Durum', VEHICLE.name));
  const gate = sectionGate(ctx, ctx.state.snapshot);
  if (gate) { root.append(gate); return root; }
  const s = ctx.state.snapshot.value?.data ?? null;
  if (!s) {
    root.append(card('', empty('car', 'Henüz araç verisi yok', 'Kafa ünitesi sunucuya ilk anlık görüntüyü gönderdiğinde burada görünür.')));
    return root;
  }
  if (s.origin === 'sim') {
    root.append(h('div', { class: 'sim-banner', attrs: { role: 'note' } }, icon('sim'),
      h('div', {}, h('strong', { text: 'SİMÜLASYON VERİSİ' }), h('span', { text: 'Gerçek araçtan değil, kafa ünitesinin simülasyonundan.' }))));
  }
  const running = s.ignitionOn && s.connected;
  const dtcTone: Tone = s.dtcs.some((c) => describeDtc(c).severity === 'critical') ? 'crit' : s.dtcs.length ? 'warn' : 'ok';
  const alertTone: Tone = s.alerts.some((a) => a.kind === 'critical') ? 'crit' : s.alerts.length ? 'warn' : 'ok';
  root.append(
    hero(s, ctx.now),
    h('div', { class: 'grid2' },
      metric('Motor suyu', 'thermo', f0(s.coolantC), '°C', coolantState(s.coolantC), coolantBar(s.coolantC)),
      metric('Akü', 'battery', f2(s.batteryV), 'V', batteryState(s.batteryV, running))),
    h('div', { class: 'grid2' },
      counter('Uyarı', 'warn', s.alerts.length, alertTone),
      counter('Arıza kodu', 'wrench', s.dtcs.length, dtcTone)),
  );
  if (s.trip) root.append(tripCard(s.trip));
  const a = alertsCard(s); if (a) root.append(a);
  const d = dtcCard(s); if (d) root.append(d);
  return root;
}
