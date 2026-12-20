/** Park: son park konumu, yön ve uzaklık, harita bağlantıları, "Buraya park ettim", geçmiş. */
import type { ParkLocation } from '../../../src/shared/api';
import type { Ctx, PhonePos } from '../context';
import { distanceParts, distanceText, hhmm, relativeTime } from '../format';
import { appleMapsUrl, bearingDeg, compassName, coordsText, distanceM, googleMapsUrl } from '../geo';
import { icon } from '../icons';
import { bigValue, btn, card, empty, h, linkBtn, pageHead, sectionTitle, toast } from '../ui';
import { sectionGate } from './common';
import { parkVisual } from './parkVisual';

const WALK_MS = 1.3; // ortalama yürüme hızı (m/s)
const SOURCE: Record<ParkLocation['source'], string> = { headunit: 'Kafa ünitesi', phone: 'Telefon', shortcut: 'Kestirme' };

type Flow =
  | { stage: 'idle' } | { stage: 'locating' } | { stage: 'saving'; pos: PhonePos }
  | { stage: 'confirm'; pos: PhonePos } | { stage: 'error'; message: string };
let flow: Flow = { stage: 'idle' };
let locatingDistance = false;

function capitalize(t: string): string {
  return t.charAt(0).toLocaleUpperCase('tr-TR') + t.slice(1);
}

function meta(label: string, value: string, wide = false): HTMLElement {
  return h('div', { class: wide ? 'meta wide' : 'meta' }, h('span', { class: 'lbl', text: label }), h('span', { class: 'meta-v', text: value }));
}

function distanceBlock(ctx: Ctx, p: ParkLocation): HTMLElement {
  const me = ctx.phonePos;
  if (!me) {
    return h('div', { class: 'pk-dist' },
      h('div', { class: 'pk-when', text: `${relativeTime(p.at, ctx.now)} park edildi` }),
      h('p', { class: 'muted', text: 'Konumunu paylaşırsan uzaklığı ve yönü gösteririm.' }),
      btn(locatingDistance ? 'Konum alınıyor…' : 'Uzaklığı göster', () => {
        locatingDistance = true; ctx.rerender();
        ctx.locate().catch((e: Error) => toast(e.message, 'warn')).finally(() => { locatingDistance = false; ctx.rerender(); });
      }, { icon: 'locate', cls: 'secondary', disabled: locatingDistance }));
  }
  const d = distanceM(me, p);
  const mins = Math.max(1, Math.round(d / WALK_MS / 60));
  return h('div', { class: 'pk-dist' },
    h('span', { class: 'lbl', text: 'Araca uzaklık' }),
    bigValue(...distanceParts(d)),
    h('p', { class: 'pk-dir', text: d < 30 ? 'Hemen yakınında' : capitalize(`${compassName(bearingDeg(me, p))} yönünde`) }),
    d < 30 ? null : h('p', { class: 'muted small', text: `yürüyerek ~${mins} dk` }));
}

function heroCard(ctx: Ctx, p: ParkLocation): HTMLElement {
  return card('park-hero',
    h('div', { class: 'pk-top' },
      h('div', { class: 'pk-visual' }, parkVisual(p, ctx.phonePos, p.accuracyM)),
      distanceBlock(ctx, p)),
    h('div', { class: 'actions' },
      linkBtn('Apple Haritalar’da yol tarifi', appleMapsUrl(p), { icon: 'walk', cls: 'primary block' }),
      linkBtn('Google Haritalar', googleMapsUrl(p), { icon: 'external', cls: 'secondary block' })),
    h('div', { class: 'metas' },
      meta('Park edildi', `${hhmm(p.at)} · ${relativeTime(p.at, ctx.now)}`),
      meta('Kaynak', SOURCE[p.source]),
      meta('Doğruluk', p.accuracyM !== null ? `±${Math.round(p.accuracyM)} m` : 'Bilinmiyor'),
      meta('Koordinat', coordsText(p), true)),
    p.note ? h('p', { class: 'pk-note', text: p.note }) : null);
}

function parkHereCard(ctx: Ctx): HTMLElement {
  const set = (f: Flow) => { flow = f; ctx.rerender(); };
  const start = () => {
    set({ stage: 'locating' });
    ctx.locate().then((pos) => set({ stage: 'confirm', pos })).catch((e: Error) => set({ stage: 'error', message: e.message }));
  };
  const save = (pos: PhonePos) => {
    set({ stage: 'saving', pos });
    const body: ParkLocation = { lat: pos.lat, lon: pos.lon, accuracyM: pos.accuracyM, at: Date.now(), source: 'phone' };
    ctx.backend.postPark(body)
      .then(() => { flow = { stage: 'idle' }; toast('Park konumu kaydedildi', 'ok'); return ctx.refresh(); })
      .catch((e: Error) => set({ stage: 'error', message: e.message || 'Kaydedilemedi' }));
  };
  const body = h('div', { class: 'ph-body' });
  switch (flow.stage) {
    case 'idle':
      body.append(h('p', { class: 'muted', text: 'Telefonun GPS konumunu son park yeri olarak kaydeder.' }),
        btn('Buraya park ettim', start, { icon: 'pin', cls: 'secondary block' }));
      break;
    case 'locating':
      body.append(btn('Konum alınıyor…', () => undefined, { icon: 'locate', cls: 'secondary block busy', disabled: true }));
      break;
    case 'confirm':
    case 'saving': {
      const pos = flow.pos;
      body.append(h('p', { text: `Konum bulundu · ±${pos.accuracyM ?? '?'} m` }), h('p', { class: 'muted small', text: coordsText(pos) }),
        h('div', { class: 'row2' },
          btn('Vazgeç', () => set({ stage: 'idle' }), { cls: 'ghost', disabled: flow.stage === 'saving' }),
          btn(flow.stage === 'saving' ? 'Kaydediliyor…' : 'Kaydet', () => save(pos), { icon: 'check', cls: 'primary', disabled: flow.stage === 'saving' })));
      break;
    }
    case 'error':
      body.append(h('p', { class: 't-warn', text: flow.message }),
        btn('Tekrar dene', start, { icon: 'refresh', cls: 'secondary block' }));
      break;
  }
  return card('park-here', sectionTitle('Buraya park ettim'), body);
}

function historyCard(ctx: Ctx, items: ParkLocation[]): HTMLElement | null {
  const rest = items.slice(1);
  if (rest.length === 0) return null;
  return card('list-card', sectionTitle('Geçmiş'),
    h('ul', { class: 'rows' }, ...rest.map((p) => {
      const sub = ctx.phonePos ? `${SOURCE[p.source]} · ${distanceText(distanceM(ctx.phonePos, p))} uzakta` : SOURCE[p.source];
      return h('li', {}, h('a', { class: 'row link', attrs: { href: appleMapsUrl(p), target: '_blank', rel: 'noopener' } },
        h('span', { class: 'row-ico t-muted' }, icon(p.source === 'headunit' ? 'car' : p.source === 'shortcut' ? 'bolt' : 'pin')),
        h('div', { class: 'row-main' }, h('div', { text: relativeTime(p.at, ctx.now) }), h('div', { class: 'muted small', text: sub })),
        icon('chevron', 'ico sm chev')));
    })));
}

export function renderPark(ctx: Ctx): HTMLElement {
  const root = h('div', { class: 'screen park' }, pageHead('Park', 'Aracını bıraktığın yer'));
  const gate = sectionGate(ctx, ctx.state.park);
  if (gate) { root.append(gate); return root; }
  const p = ctx.state.park.value?.data ?? null;
  if (p) root.append(heroCard(ctx, p));
  else root.append(card('', empty('pin', 'Park konumu yok', 'Kafa ünitesi kontak kapanınca, ya da sen “Buraya park ettim” deyince konum burada görünür.')));
  root.append(parkHereCard(ctx));
  const hist = historyCard(ctx, ctx.state.parkHistory.value?.data ?? []);
  if (hist) root.append(hist);
  return root;
}
