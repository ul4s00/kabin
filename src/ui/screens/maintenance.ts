import type { DueInfo } from '../../core/maintenance/maintenance';
import { button, h, setText } from '../dom';
import { f0, isoToday } from '../format';
import type { ScreenFactory } from './types';

const STATE_LABEL: Record<DueInfo['state'], string> = { due: 'Zamanı geldi', soon: 'Yaklaşıyor', ok: 'Tamam', unknown: 'Kayıt yok' };

export const maintenanceScreen: ScreenFactory = (app) => {
  const list = h('div', { class: 'mnt-list' });
  const odo = h('strong', { class: 'odo' });
  const odoInput = h('input', { attrs: { type: 'number', inputmode: 'numeric', min: '0', step: '1', placeholder: 'Gösterge km', 'aria-label': 'Kilometre sayacı' } });

  const render = () => {
    const km = app.book.odometer();
    setText(odo, km === null ? 'Girilmedi' : `${f0(km)} km`);
    list.replaceChildren(...app.book.status(Date.now()).map((d) => {
      const left = [d.kmLeft !== null ? `${f0(d.kmLeft)} km` : null, d.daysLeft !== null ? `${f0(d.daysLeft)} gün` : null].filter(Boolean).join(' · ');
      return h('article', { class: 'mnt', attrs: { 'data-state': d.state } },
        h('div', { class: 'mnt-main' },
          h('strong', { text: d.item.title }),
          h('span', { class: 'muted small', text: [
            d.item.intervalKm ? `${f0(d.item.intervalKm)} km` : null, d.item.intervalMonths ? `${d.item.intervalMonths} ay` : null,
          ].filter(Boolean).join(' / ') + (d.item.note ? ` · ${d.item.note}` : '') })),
        h('div', { class: 'mnt-left' }, h('span', { class: 'pill state', text: STATE_LABEL[d.state] }), h('span', { class: 'small', text: left ? `${left} kaldı` : '' })),
        button('Yapıldı', app.parkedOnly(() => {
          app.book.markDone(d.item.id, app.book.odometer(), isoToday());
          app.toast(`${d.item.title} bugün yapıldı olarak kaydedildi.`);
          render();
        }), { icon: 'check', cls: 'ghost small needs-parked' }));
    }));
  };

  const el = h('div', { class: 'screen maintenance' },
    h('section', { class: 'card odo-card' },
      h('div', {}, h('span', { class: 'lbl', text: 'Kilometre sayacı' }), odo,
        h('div', { class: 'muted small', text: 'OBD kilometreyi güvenilir vermez; göstergedekini bir kez gir, yolculuklar üstüne eklenir.' })),
      h('div', { class: 'row needs-parked' }, odoInput, button('Kaydet', app.parkedOnly(() => {
        const v = parseInt(odoInput.value, 10);
        if (!(v > 0)) { app.toast('Geçerli bir kilometre gir.', 'warn'); return; }
        app.book.setOdometer(v);
        odoInput.value = '';
        render();
      }), { cls: 'primary' }))),
    h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Bakım takvimi' }), list));
  render();
  return { el, update(kind) { if (kind === 'trips') render(); }, destroy() {} };
};
