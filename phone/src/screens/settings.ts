/** Ayarlar: sunucu eşleştirme, veri kaynağı, iPhone rehberleri, çıkış. */
import { ApiClient, ApiFailure, normalizeBaseUrl } from '../api';
import { ApiBackend } from '../backend';
import type { Ctx } from '../context';
import { icon } from '../icons';
import { isPaired, type OriginPref } from '../prefs';
import { MemoryStringStore } from '../storage';
import { btn, card, dot, h, pageHead, sectionTitle, toast } from '../ui';
import { openInstallGuide, openShortcutGuide } from './guide';

const KIND: Record<string, string> = { headunit: 'kafa ünitesi', phone: 'telefon', shortcut: 'kestirme' };
const ORIGINS: ReadonlyArray<{ id: OriginPref; label: string; hint: string }> = [
  { id: 'auto', label: 'Otomatik', hint: 'Gerçek araç verisi varsa o; yoksa simülasyon (etiketli).' },
  { id: 'real', label: 'Gerçek', hint: 'Yalnızca araçtan (OBD) gelen veri.' },
  { id: 'sim', label: 'Simülasyon', hint: 'Kafa ünitesinin simülasyon verisi. Her ekranda etiketli.' },
];

let draft: { url: string; token: string } | null = null;
let test: { busy: boolean; ok: string | null; error: string | null } = { busy: false, ok: null, error: null };
let showToken = false;

function field(label: string, input: HTMLInputElement, extra?: HTMLElement): HTMLElement {
  return h('label', { class: 'field' }, h('span', { class: 'lbl', text: label }), h('div', { class: 'field-row' }, input, extra ?? null));
}

function pairCard(ctx: Ctx): HTMLElement {
  const d = draft ?? (draft = { url: ctx.prefs.baseUrl, token: ctx.prefs.token });
  const url = h('input', { class: 'input', attrs: { type: 'url', inputmode: 'url', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'https://sunucu.tailnet.ts.net:8787', value: d.url, 'aria-label': 'Sunucu adresi' } });
  url.addEventListener('input', () => { d.url = url.value; });
  const token = h('input', { class: 'input', attrs: { type: showToken ? 'text' : 'password', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', autocomplete: 'off', placeholder: 'Cihaz jetonu', value: d.token, 'aria-label': 'Cihaz jetonu' } });
  token.addEventListener('input', () => { d.token = token.value; });
  const eye = btn('', () => { showToken = !showToken; ctx.rerender(); }, { icon: showToken ? 'hide' : 'lock', cls: 'icon-btn', label: showToken ? 'Jetonu gizle' : 'Jetonu göster' });

  const tryIt = async () => {
    test = { busy: true, ok: null, error: null }; ctx.rerender();
    try {
      const base = normalizeBaseUrl(d.url);
      const info = ctx.demo ? await ctx.backend.me()
        : await new ApiBackend(new ApiClient({ baseUrl: base, token: d.token.trim(), store: new MemoryStringStore() })).me();
      test = { busy: false, ok: `${info.name} (${KIND[info.kind] ?? info.kind})`, error: null };
      d.url = base; d.token = d.token.trim();
      ctx.updatePrefs({ baseUrl: base, token: d.token, deviceName: info.name });
      toast('Bağlantı kuruldu', 'ok');
    } catch (e) {
      const msg = e instanceof ApiFailure ? e.message : 'Bağlanılamadı';
      test = { busy: false, ok: null, error: msg };
      ctx.rerender();
    }
  };

  const paired = ctx.demo || isPaired(ctx.prefs);
  const status = ctx.demo ? 'Örnek modda · sunucu kullanılmıyor'
    : paired ? `Bağlı${ctx.prefs.deviceName ? ` · ${ctx.prefs.deviceName}` : ''}` : 'Eşleştirilmedi';
  return card('pair',
    sectionTitle('Sunucu'),
    h('div', { class: 'pair-status' }, dot(paired ? 'ok' : 'muted'), h('span', { text: status })),
    ctx.state.unauthorized ? h('p', { class: 't-crit small', text: 'Jeton geçersiz ya da iptal edilmiş. Sunucuda yeni jeton üretip buraya gir.' }) : null,
    field('Sunucu adresi', url),
    field('Cihaz jetonu', token, eye),
    btn(test.busy ? 'Deneniyor…' : 'Bağlantıyı dene', () => void tryIt(), { icon: 'link', cls: 'primary block', disabled: test.busy }),
    test.ok ? h('p', { class: 'result t-ok' }, icon('check', 'ico sm'), h('span', { text: `Bağlandı: ${test.ok}` })) : null,
    test.error ? h('p', { class: 'result t-crit' }, icon('warn', 'ico sm'), h('span', { text: test.error })) : null,
    h('p', { class: 'muted small', text: 'Jeton sunucuda üretilir ve yalnızca bu telefonda saklanır. Tailscale açıkken her yerden çalışır.' }));
}

function originCard(ctx: Ctx): HTMLElement {
  const seg = h('div', { class: 'seg', attrs: { role: 'radiogroup', 'aria-label': 'Veri kaynağı' } });
  for (const o of ORIGINS) {
    const on = ctx.prefs.origin === o.id;
    seg.append(h('button', {
      class: `seg-btn${on ? ' on' : ''}`, attrs: { type: 'button', role: 'radio', 'aria-checked': String(on) },
      on: { click: () => { if (!on) ctx.updatePrefs({ origin: o.id }); ctx.rerender(); } },
    }, h('span', { text: o.label })));
  }
  const cur = ORIGINS.find((o) => o.id === ctx.prefs.origin);
  return card('', sectionTitle('Veri kaynağı'), seg, h('p', { class: 'muted small', text: cur?.hint ?? '' }));
}

function navRow(ic: Parameters<typeof icon>[0], title: string, sub: string, onClick: () => void): HTMLElement {
  return h('li', {}, h('button', { class: 'row link', attrs: { type: 'button' }, on: { click: onClick } },
    h('span', { class: 'row-ico t-accent' }, icon(ic)),
    h('div', { class: 'row-main' }, h('div', { text: title }), h('div', { class: 'muted small', text: sub })),
    icon('chevron', 'ico sm chev')));
}

export function renderSettings(ctx: Ctx): HTMLElement {
  const root = h('div', { class: 'screen settings' }, pageHead('Ayarlar'));
  root.append(
    pairCard(ctx),
    originCard(ctx),
    card('list-card', sectionTitle('iPhone'), h('ul', { class: 'rows' },
      navRow('bolt', 'Kestirme ile park konumu', 'Arabadan inince konumu kendiliğinden kaydet', () => openShortcutGuide(ctx.prefs.baseUrl)),
      navRow('plus', 'Ana ekrana ekle', 'Kabin’i uygulama gibi aç', openInstallGuide))),
  );
  if (!ctx.demo && isPaired(ctx.prefs)) {
    root.append(btn('Çıkış yap', () => {
      if (!confirm('Bu telefonun sunucu bağlantısı ve önbelleği silinsin mi?')) return;
      draft = null; test = { busy: false, ok: null, error: null };
      ctx.logout();
      toast('Çıkış yapıldı');
    }, { icon: 'logout', cls: 'danger block' }));
  }
  root.append(h('p', { class: 'footnote', text: `Kabin Telefon · sürüm ${__APP_VERSION__}` }));
  return root;
}
