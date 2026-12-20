/** Ekranlar arası ortak parçalar: yükleniyor iskeleti, hata kartı, eşleşme yok. */
import type { Ctx } from '../context';
import type { Section } from '../state';
import { btn, card, empty, h } from '../ui';

export function skeleton(rows = 3): HTMLElement {
  const wrap = h('div', { class: 'skeleton', attrs: { 'aria-busy': 'true', 'aria-label': 'Yükleniyor' } });
  for (let i = 0; i < rows; i++) wrap.append(h('div', { class: `sk sk-${i === 0 ? 'hero' : 'row'}` }));
  return wrap;
}

/**
 * Bölüm verisi yoksa gösterilecek öğe (iskelet, eşleşme yok, hata); veri varsa null.
 * Veri önbellekten geliyorsa null döner (ekran veriyi gösterir, üst çubuk "çevrimdışı" der).
 */
export function sectionGate<T>(ctx: Ctx, s: Section<T>): HTMLElement | null {
  if (s.value) return null;
  if (!ctx.demo && (!ctx.prefs.baseUrl || !ctx.prefs.token)) return notPaired(ctx);
  if (s.error) {
    return card('error-card', empty('offline', s.failure === 'unauthorized' ? 'Eşleştirme geçersiz' : 'Veri alınamadı', s.error,
      btn('Tekrar dene', () => void ctx.refresh(), { icon: 'refresh', cls: 'secondary' })));
  }
  return skeleton();
}

export function notPaired(ctx: Ctx): HTMLElement {
  return card('', empty('link', 'Sunucuyla eşleştir',
    'Kabin sunucusunun adresini ve bu telefon için üretilen cihaz jetonunu Ayarlar’a gir.',
    btn('Ayarlara git', () => ctx.go('settings'), { icon: 'settings', cls: 'primary' })));
}

/** "ÖRNEK VERİ" ya da "SİMÜLASYON" gibi veri kaynağı açıklaması (ekran altı). */
export function footnote(text: string): HTMLElement {
  return h('p', { class: 'footnote', text });
}
