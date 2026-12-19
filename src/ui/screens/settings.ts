import { button, h } from '../dom';
import { PAINTS, type Settings, type ThemePref } from '../settings';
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

export const settingsScreen: ScreenFactory = (app) => {
  const el = h('div', { class: 'screen settings' });
  const set = (p: Partial<Settings>) => { app.updateSettings(p); render(); };

  function render(): void {
    const s = app.settings;
    const home = h('input', { attrs: { type: 'text', value: app.memory.get('home') ?? '', placeholder: 'Ev adresi', 'aria-label': 'Ev adresi' } });
    const work = h('input', { attrs: { type: 'text', value: app.memory.get('work') ?? '', placeholder: 'İş adresi', 'aria-label': 'İş adresi' } });
    const server = h('input', { attrs: { type: 'url', value: s.serverUrl, placeholder: 'https://ulas-server…', 'aria-label': 'Sunucu adresi' } });
    el.replaceChildren(
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Görünüm' }),
        h('div', { class: 'set-row' }, h('div', { text: 'Tema' }),
          seg<ThemePref>([['auto', 'Otomatik'], ['day', 'Gündüz'], ['night', 'Gece']], s.theme, (v) => set({ theme: v }))),
        h('div', { class: 'muted small', text: `Otomatik: ${s.nightFromHour}:00 – ${s.nightToHour}:00 arası gece. Aşama 1’de ışık sensörü / far sinyali ve gün batımı saatine bağlanacak.` }),
        h('div', { class: 'set-row' }, h('div', { text: 'Araç rengi' }),
          h('div', { class: 'swatches' }, ...PAINTS.map((p) => h('button', {
            class: `swatch ${s.paint === p.id ? 'on' : ''}`, attrs: { type: 'button', 'aria-label': p.label, style: `--c:${p.color}` },
            on: { click: () => set({ paint: p.id }) },
          })))),
        toggle('Animasyonları azalt', s.reduceMotion, () => set({ reduceMotion: !s.reduceMotion }), 'Zayıf donanımda akıcılık için'),
      ),
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Asistan' }),
        toggle('Sesli yanıt', s.voiceReplies, () => set({ voiceReplies: !s.voiceReplies })),
        h('div', { class: 'set-row needs-parked' }, h('div', { text: 'Ev / iş' }), h('div', { class: 'row' }, home, work,
          button('Kaydet', app.parkedOnly(() => {
            for (const [k, inp] of [['home', home], ['work', work]] as const) {
              const v = inp.value.trim();
              if (v) app.memory.set(k, v); else app.memory.remove(k);
            }
            app.toast('Adresler kaydedildi.');
          }), { cls: 'primary' }))),
        h('div', { class: 'set-row needs-parked' }, h('div', {}, h('div', { text: 'Sunucu' }), h('div', { class: 'muted small', text: 'Boşsa yalnızca cihazdaki asistan çalışır. API anahtarı burada değil, sunucuda durur.' })),
          h('div', { class: 'row' }, server, button('Kaydet', app.parkedOnly(() => set({ serverUrl: server.value.trim() })), { cls: 'primary' })))),
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Veri kaynağı' }),
        h('div', { class: 'set-row' }, h('div', {}, h('div', { text: app.origin === 'sim' ? 'Simülasyon' : 'Gerçek OBD' }),
          h('div', { class: 'muted small', text: 'Gerçek OBD için Android kabuğu ve Bluetooth ELM327 adaptörü gerekir (Aşama 2). Simülasyon ve gerçek kayıtlar ayrı tutulur.' })),
          button('Simülasyon paneli', () => document.querySelector<HTMLButtonElement>('.pill.origin')?.click(), { icon: 'sim', cls: 'ghost' }))),
      h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Hakkında' }),
        h('p', { class: 'muted small', text: `Kabin ${__APP_VERSION__} · prototip · Platform: ${app.bridge.kind === 'web-mock' ? 'tarayıcı önizlemesi' : 'Android'}` })),
    );
  }
  render();
  return { el, update(kind) { if (kind === 'drive') render(); }, destroy() {} };
};
