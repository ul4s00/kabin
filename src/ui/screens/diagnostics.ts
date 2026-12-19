import { describeDtc, type DtcInfo } from '../../core/dtc/dtcDb';
import { button, h, setText } from '../dom';
import { clock } from '../format';
import type { ScreenFactory } from './types';

const SEVERITY_LABEL: Record<DtcInfo['severity'], string> = { info: 'Bilgi', warn: 'Dikkat', critical: 'Ciddi' };

/** Arıza kodu okuma. Bilerek "kodları sil" yok: sistem salt-okunurdur. */
export const diagnosticsScreen: ScreenFactory = (app) => {
  const list = h('div', { class: 'dtc-list' });
  const meta = h('div', { class: 'muted small' });
  let busy = false;

  const read = async () => {
    if (busy) return;
    if (app.conn.state !== 'connected') { app.toast('OBD bağlı değil.', 'warn'); return; }
    busy = true;
    setText(meta, 'Okunuyor…');
    const { stored, pending } = await app.source.readDtcs();
    busy = false;
    const items = [...stored.map((c) => ({ c, pending: false })), ...pending.map((c) => ({ c, pending: true }))];
    setText(meta, `${clock(new Date())} itibarıyla · ${stored.length} kayıtlı, ${pending.length} bekleyen`);
    list.replaceChildren(...(items.length ? items.map(({ c, pending: p }) => {
      const d = describeDtc(c);
      return h('article', { class: 'dtc', attrs: { 'data-sev': d.severity } },
        h('div', { class: 'dtc-code' }, h('strong', { text: d.code }), h('span', { class: 'pill sev', text: SEVERITY_LABEL[d.severity] }), p ? h('span', { class: 'pill', text: 'Bekleyen' }) : null),
        h('div', { class: 'dtc-title', text: d.title }),
        h('div', { class: 'muted small', text: d.system }),
        h('div', { class: 'dtc-advice', text: d.advice }));
    }) : [h('div', { class: 'empty ok', text: 'Kayıtlı arıza kodu yok.' })]));
  };

  const el = h('div', { class: 'screen diagnostics' },
    h('section', { class: 'card' },
      h('div', { class: 'row space' }, h('h3', { class: 'card-title', text: 'Arıza kodları' }), button('Kodları oku', () => void read(), { icon: 'warn', cls: 'primary' })),
      meta, list),
    h('section', { class: 'card note' },
      h('h3', { class: 'card-title', text: 'Salt-okunur' }),
      h('p', { text: 'Kabin araca yalnızca veri okuma komutları gönderir. Arıza kodu silme, ECU’ya yazma ya da herhangi bir parçayı çalıştırma özelliği bilerek yoktur ve adaptöre giden her komut bir izin listesinden geçer.' }),
      h('p', { class: 'muted small', text: 'Açıklamalar genel SAE tanımlarıdır. Üreticiye özel kodların kesin anlamı için servis belgesine bakılmalıdır.' })));
  void read();
  return { el, update() {}, destroy() {} };
};
