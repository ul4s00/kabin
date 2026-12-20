import { ApiFailure, failureText } from '../../sync/ServerClient';
import { applyServerSettings } from '../appSync';
import { button, h, setAttr, setText } from '../dom';
import type { ChangeKind, KabinApp } from '../KabinApp';
import { syncDetailText } from '../syncText';

/**
 * Ayarlar → Sunucu: adres + cihaz jetonu (yalnızca park hâlinde), bağlantı
 * denemesi ve eşitleme durumu. Asistan da aynı adres/jetonu kullanır.
 * API anahtarı burada değil, sunucuda durur.
 */
export function serverCard(app: KabinApp): { el: HTMLElement; update(kind: ChangeKind): void } {
  const url = h('input', { attrs: { type: 'url', value: app.settings.serverUrl, placeholder: 'https://ulas-server…:8787', 'aria-label': 'Sunucu adresi', autocomplete: 'off', spellcheck: 'false' } });
  const token = h('input', { attrs: { type: 'password', value: app.deviceToken(), placeholder: 'Cihaz jetonu', 'aria-label': 'Cihaz jetonu', autocomplete: 'off' } });
  const status = h('div', { class: 'sync-line small' });
  const result = h('div', { class: 'muted small' });

  const save = app.parkedOnly(() => {
    applyServerSettings(app, url.value, token.value);
    app.toast(app.sync.configured ? 'Sunucu ayarları kaydedildi.' : 'Sunucu kapatıldı; yalnızca cihazdaki asistan çalışır.');
  });

  const test = app.parkedOnly(() => {
    if (url.value.trim() !== app.settings.serverUrl || token.value.trim() !== app.deviceToken()) applyServerSettings(app, url.value, token.value);
    if (!app.sync.configured) { setText(result, 'Önce adres ve jetonu gir.'); return; }
    setText(result, 'Deneniyor…');
    app.sync.testConnection().then(
      (me) => setText(result, `Bağlandı: ${me.name} (${me.kind === 'headunit' ? 'kafa ünitesi' : me.kind}).`),
      (e: unknown) => setText(result, e instanceof ApiFailure ? failureText(e) : 'Bağlantı kurulamadı.'),
    );
  });

  const render = () => {
    const st = app.sync.status;
    setText(status, syncDetailText(st));
    setAttr(status, 'data-state', st.state);
  };

  const el = h('section', { class: 'card server-card' }, h('h3', { class: 'card-title', text: 'Sunucu' }),
    h('p', { class: 'muted small', text: 'Yolculuk, bakım, anlık durum ve park konumu sunucuya eşitlenir; asistan da buradan yanıt alır. API anahtarı istemcide değil, sunucuda durur. Boş bırakılırsa her şey cihazda çalışır.' }),
    h('div', { class: 'server-form needs-parked' }, url, token,
      h('div', { class: 'row' }, button('Kaydet', save, { cls: 'primary' }), button('Bağlantıyı dene', test, { icon: 'plug', cls: 'ghost' }))),
    result, status);
  render();
  return { el, update(kind) { if (kind === 'sync') render(); } };
}
