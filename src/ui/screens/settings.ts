import { loadVoicePrefs, saveVoicePrefs } from '../../core/assistant/voice';
import { sunTimes, validLocation } from '../../core/sun';
import { button, h } from '../dom';
import { clock, f2 } from '../format';
import type { KabinApp } from '../KabinApp';
import { PAINTS, type Settings, type ThemePref } from '../settings';
import { serverCard } from './settingsServer';
import type { ScreenFactory } from './types';

function seg<T extends string>(options: ReadonlyArray<[T, string]>, current: T, pick: (v: T) => void): HTMLElement {
  return h('div', { class: 'seg' }, ...options.map(([v, label]) => {
    const b = button(label, () => pick(v));
    b.classList.toggle('on', v === current);
    return b;
  }));
}

function toggle(label: string, on: boolean, flip: () => void, hint?: string): HTMLElement {
  return h('div', { class: 'set-row' },
    h('div', {}, h('div', { text: label }), hint ? h('div', { class: 'muted small', text: hint }) : null),
    h('button', { class: `switch ${on ? 'on' : ''}`, attrs: { type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label }, on: { click: flip } }));
}

/** Otomatik temanın şu an neye göre karar verdiği. */
function themeHint(app: KabinApp): string {
  if (app.nativeNight !== null) return `Otomatik: ünitenin gece sinyaline göre (şu an ${app.nativeNight ? 'gece' : 'gündüz'}).`;
  const t = sunTimes(Date.now(), app.settings.location);
  if (t.polar) return `Otomatik: bu konumda güneş bugün ${t.polar === 'day' ? 'batmıyor' : 'doğmuyor'}.`;
  return `Otomatik: gün doğumu ${clock(new Date(t.sunrise as number))}, batımı ${clock(new Date(t.sunset as number))}. Far sinyali gelirse o önceliklidir.`;
}

function locationRow(app: KabinApp, set: (p: Partial<Settings>) => void): HTMLElement {
  const { lat, lon } = app.settings.location;
  const num = (v: number, label: string) => h('input', { class: 'coord', attrs: { type: 'number', inputmode: 'decimal', step: '0.01', value: String(v), 'aria-label': label } });
  const latIn = num(lat, 'Enlem'), lonIn = num(lon, 'Boylam');
  const save = app.parkedOnly(() => {
    const p = { lat: parseFloat(latIn.value.replace(',', '.')), lon: parseFloat(lonIn.value.replace(',', '.')) };
    if (!validLocation(p)) { app.toast('Geçerli bir enlem/boylam gir.', 'warn'); return; }
    set({ location: p });
    app.toast('Konum kaydedildi.');
  });
  const fromDevice = app.android ? button('', app.parkedOnly(() => {
    const loc = app.android?.lastLocation();
    if (!loc) { app.toast('Ünite konumu henüz bilinmiyor.', 'warn'); return; }
    set({ location: { lat: Math.round(loc.lat * 100) / 100, lon: Math.round(loc.lon * 100) / 100 } });
  }), { icon: 'pin', cls: 'icon-btn ghost', title: 'Ünitenin konumunu al' }) : null;
  return h('div', { class: 'set-row stack needs-parked' },
    h('div', {}, h('div', { text: 'Konum' }), h('div', { class: 'muted small', text: `${f2(lat)}, ${f2(lon)} · gün doğumu/batımı için (enlem, boylam)` })),
    h('div', { class: 'row' }, latIn, lonIn, fromDevice, button('Kaydet', save, { cls: 'primary' })));
}

export const settingsScreen: ScreenFactory = (app) => {
  const el = h('div', { class: 'screen settings' });
  const set = (p: Partial<Settings>) => { app.updateSettings(p); render(); };
  let server = serverCard(app);

  function render(): void {
    const s = app.settings;
    const home = h('input', { attrs: { type: 'text', value: app.memory.get('home') ?? '', placeholder: 'Ev adresi', 'aria-label': 'Ev adresi' } });
    const work = h('input', { attrs: { type: 'text', value: app.memory.get('work') ?? '', placeholder: 'İş adresi', 'aria-label': 'İş adresi' } });
    server = serverCard(app);
    el.replaceChildren(
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Görünüm' }),
        h('div', { class: 'set-row' }, h('div', { text: 'Tema' }),
          seg<ThemePref>([['auto', 'Otomatik'], ['day', 'Gündüz'], ['night', 'Gece']], s.theme, (v) => set({ theme: v }))),
        h('div', { class: 'muted small theme-hint', text: themeHint(app) }),
        locationRow(app, set),
        h('div', { class: 'set-row' }, h('div', { text: 'Araç rengi' }),
          h('div', { class: 'swatches' }, ...PAINTS.map((p) => h('button', {
            class: `swatch ${s.paint === p.id ? 'on' : ''}`, attrs: { type: 'button', 'aria-label': p.label, style: `--c:${p.color}` },
            on: { click: () => set({ paint: p.id }) },
          })))),
        toggle('Animasyonları azalt', s.reduceMotion, () => set({ reduceMotion: !s.reduceMotion }), 'Zayıf donanımda akıcılık için'),
      ),
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Asistan' }),
        toggle('Sesli yanıt', s.voiceReplies, () => set({ voiceReplies: !s.voiceReplies })),
        toggle('Sesle komut (mikrofon)', loadVoicePrefs(app.kv).listen,
          () => { saveVoicePrefs(app.kv, { listen: !loadVoicePrefs(app.kv).listen }); render(); },
          'Ünitenin mikrofonu arızalı; harici mikrofon takılıysa aç. Kapalıyken hazır komutlar ya da iPhone’daki Asistan.'),
        h('div', { class: 'set-row needs-parked' }, h('div', { text: 'Ev / iş' }), h('div', { class: 'row' }, home, work,
          button('Kaydet', app.parkedOnly(() => {
            for (const [k, inp] of [['home', home], ['work', work]] as const) {
              const v = inp.value.trim();
              if (v) app.memory.set(k, v); else app.memory.remove(k);
            }
            app.toast('Adresler kaydedildi.');
          }), { cls: 'primary' }))),
      ),
      server.el,
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Veri kaynağı' }),
        h('div', { class: 'set-row' }, h('div', {}, h('div', { text: app.origin === 'sim' ? 'Simülasyon' : 'Gerçek OBD' }),
          h('div', { class: 'muted small', text: app.origin === 'sim'
            ? 'Gerçek OBD için Android kabuğu ve Bluetooth ELM327 adaptörü gerekir. Simülasyon ve gerçek kayıtlar ayrı tutulur.'
            : `${app.source.label} · Android kabuğundaki OBD servisinden salt-okunur. Simülasyon kayıtları ayrı tutulur.` })),
          app.sim ? button('Simülasyon paneli', () => document.querySelector<HTMLButtonElement>('.pill.origin')?.click(), { icon: 'sim', cls: 'ghost' }) : null)),
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Hakkında' }),
        h('p', { class: 'muted small', text: `Kabin ${__APP_VERSION__} · prototip · Platform: ${app.bridge.kind === 'web-mock' ? 'tarayıcı önizlemesi' : 'Android'}${app.availableUpdate ? ` · yeni sürüm hazır: ${app.availableUpdate.version}` : ''}` })),
    );
  }
  render();
  return {
    el,
    update(kind) {
      if (kind === 'drive') render();
      else server.update(kind);
      if (kind === 'settings') { const hint = el.querySelector('.theme-hint'); if (hint) hint.textContent = themeHint(app); }
    },
    destroy() {},
  };
};
