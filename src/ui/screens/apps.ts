import type { AppEntry } from '../../platform/PlatformBridge';
import { h } from '../dom';
import type { ScreenFactory } from './types';

/** Ünitenin kendi uygulamaları ve yüklü uygulamalar. Kabin hiçbirini değiştirmez. */
export const appsScreen: ScreenFactory = (app) => {
  const sys = h('div', { class: 'app-grid' });
  const user = h('div', { class: 'app-grid' });
  const tile = (a: AppEntry) => h('button', { class: 'app-tile', attrs: { type: 'button' }, on: { click: () => void app.bridge.launchApp(a.id) } },
    h('span', { class: 'app-glyph', text: a.glyph, attrs: { style: `--c:${a.color}` } }), h('span', { class: 'app-label', text: a.label }));
  void app.bridge.listApps().then((apps) => {
    sys.replaceChildren(...apps.filter((a) => a.system).map(tile));
    user.replaceChildren(...apps.filter((a) => !a.system).map(tile));
  });
  const el = h('div', { class: 'screen apps' },
    h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Multimedyanın kendi uygulamaları' }), sys),
    h('section', { class: 'card' }, h('h3', { class: 'card-title', text: 'Yüklü uygulamalar' }), user),
    h('p', { class: 'muted small', text: app.bridge.kind === 'web-mock' ? 'Tarayıcı önizlemesi: liste örnektir. Android’de cihazdaki gerçek uygulamalar listelenir.' : '' }));
  return { el, update() {}, destroy() {} };
};
