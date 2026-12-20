/** Bakım: kilometre ve bakım kalemlerinin durumu (hesap kafa ünitesiyle aynı: core/maintenance). */
import { dueInfo, type DueInfo, type DueState } from '../../../src/core/maintenance/maintenance';
import { f0 } from '../../../src/ui/format';
import type { Ctx } from '../context';
import { daysLeftText, kmLeftText, relativeTime } from '../format';
import { icon } from '../icons';
import { badge, card, empty, h, pageHead, type Tone } from '../ui';
import { footnote, sectionGate } from './common';

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30.44;
const RANK: Record<DueState, number> = { due: 0, soon: 1, ok: 2, unknown: 3 };
const STATE: Record<DueState, { text: string; tone: Tone }> = {
  due: { text: 'Zamanı geçti', tone: 'crit' },
  soon: { text: 'Yaklaşıyor', tone: 'warn' },
  ok: { text: 'Tamam', tone: 'ok' },
  unknown: { text: 'Kayıt yok', tone: 'muted' },
};

/** Aralığın ne kadarı kullanıldı (0–1, km ya da zaman hangisi öndeyse). */
export function usedFraction(d: DueInfo, odometerKm: number | null, now: number): number | null {
  const it = d.item;
  const parts: number[] = [];
  if (it.intervalKm && it.lastKm !== null && odometerKm !== null) parts.push((odometerKm - it.lastKm) / it.intervalKm);
  if (it.intervalMonths && it.lastDate) parts.push((now - new Date(`${it.lastDate}T00:00:00`).getTime()) / (it.intervalMonths * MONTH_DAYS * DAY_MS));
  if (parts.length === 0) return null;
  return Math.max(0, Math.min(1, Math.max(...parts)));
}

function lastDone(d: DueInfo): string {
  const it = d.item;
  const bits: string[] = [];
  if (it.lastDate) bits.push(new Date(`${it.lastDate}T00:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }));
  if (it.lastKm !== null) bits.push(`${f0(it.lastKm)} km`);
  return bits.length ? `Son: ${bits.join(' · ')}` : (it.note ?? 'Son yapılış kaydı yok');
}

function interval(d: DueInfo): string {
  const it = d.item;
  const bits: string[] = [];
  if (it.intervalKm) bits.push(`${f0(it.intervalKm)} km`);
  if (it.intervalMonths) bits.push(it.intervalMonths % 12 === 0 ? `${it.intervalMonths / 12} yıl` : `${it.intervalMonths} ay`);
  return bits.length ? `Her ${bits.join(' / ')}` : '';
}

function itemRow(d: DueInfo, odo: number | null, now: number): HTMLElement {
  const st = STATE[d.state];
  const left: string[] = [];
  if (d.kmLeft !== null) left.push(kmLeftText(d.kmLeft));
  if (d.daysLeft !== null) left.push(daysLeftText(d.daysLeft));
  const frac = usedFraction(d, odo, now);
  return h('li', { class: `mt-item s-${d.state}` },
    h('div', { class: 'mt-top' }, h('h3', { text: d.item.title }), badge(st.text, st.tone)),
    h('div', { class: 'mt-left', text: left.length ? left.join(' · ') : 'Hesaplamak için son yapılış bilgisi gerekli' }),
    frac !== null ? h('div', { class: `meter t-${st.tone}`, attrs: { role: 'img', 'aria-label': `Aralığın yüzde ${Math.round(frac * 100)}'i kullanıldı` } },
      h('span', { attrs: { style: `width:${Math.max(2, frac * 100)}%` } })) : null,
    h('div', { class: 'mt-meta muted small' }, h('span', { text: lastDone(d) }), h('span', { text: interval(d) })));
}

export function renderMaintenance(ctx: Ctx): HTMLElement {
  const root = h('div', { class: 'screen maintenance' }, pageHead('Bakım', 'Kafa ünitesindeki bakım defteri'));
  const gate = sectionGate(ctx, ctx.state.maintenance);
  if (gate) { root.append(gate); return root; }
  const m = ctx.state.maintenance.value?.data ?? null;
  if (!m) {
    root.append(card('', empty('wrench', 'Bakım defteri yok', 'Kafa ünitesinde bakım kaydı girildiğinde burada görünür.')));
    return root;
  }
  const odo = m.odometerKm ?? ctx.state.snapshot.value?.data?.odometerKm ?? null;
  const infos = m.items.map((it) => dueInfo(it, odo, ctx.now)).sort((a, b) => RANK[a.state] - RANK[b.state]);
  const count = (s: DueState) => infos.filter((i) => i.state === s).length;
  const summary = h('div', { class: 'mt-sum' });
  const SUM: Record<'due' | 'soon' | 'ok', string> = { due: 'Gecikmiş', soon: 'Yaklaşan', ok: 'Tamam' };
  for (const s of ['due', 'soon', 'ok'] as const) {
    summary.append(h('div', { class: `mt-sum-i t-${STATE[s].tone}` }, h('span', { class: 'num', text: String(count(s)) }), h('span', { text: SUM[s] })));
  }
  root.append(
    card('odo-card',
      h('div', { class: 'odo-row' },
        h('div', {}, h('span', { class: 'lbl', text: 'Kilometre' }),
          h('div', { class: 'big' }, h('span', { class: 'big-num', text: f0(odo) }), h('span', { class: 'big-unit', text: 'km' }))),
        h('span', { class: 'odo-ico' }, icon('gauge'))),
      h('p', { class: 'muted small', text: `Defter ${relativeTime(m.updatedAt, ctx.now)} güncellendi` }),
      summary),
    h('ul', { class: 'mt-list' }, ...infos.map((d) => itemRow(d, odo, ctx.now))),
    footnote('Bakım kaydı kafa ünitesinden girilir. Aralıklar yaklaşıktır; servis kitapçığından doğrula.'),
  );
  return root;
}
