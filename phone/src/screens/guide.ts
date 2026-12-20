/** Alttan açılan rehber sayfaları: iOS Kestirmeler ile park konumu, ana ekrana ekleme. */
import { icon } from '../icons';
import { btn, h, toast } from '../ui';

function sheet(title: string, ...body: Node[]): void {
  const close = () => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 250); };
  const wrap = h('div', { class: 'sheet-wrap', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } },
    h('div', { class: 'sheet-backdrop', on: { click: close } }),
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-head' }, h('h2', { text: title }),
        h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Kapat' }, on: { click: close } }, icon('close'))),
      h('div', { class: 'sheet-body' }, ...body)));
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
}

function copyBox(label: string, value: string): HTMLElement {
  return h('div', { class: 'copy' },
    h('span', { class: 'lbl', text: label }),
    h('code', { text: value }),
    btn('Kopyala', () => {
      navigator.clipboard?.writeText(value).then(() => toast('Kopyalandı', 'ok')).catch(() => toast('Kopyalanamadı; elle seç', 'warn'));
    }, { icon: 'copy', cls: 'ghost small' }));
}

function steps(items: string[]): HTMLElement {
  return h('ol', { class: 'steps' }, ...items.map((t) => h('li', { text: t })));
}

export function openShortcutGuide(baseUrl: string): void {
  const url = `${baseUrl || 'https://<sunucu>'}/v1/park`;
  sheet('Kestirme ile park konumu',
    h('p', { class: 'muted', text: 'Arabadan inince iPhone konumu kendiliğinden sunucuya kaydeder. Menü adları iOS sürümüne göre biraz değişebilir.' }),
    steps([
      'Kestirmeler › Otomasyon › Yeni otomasyon.',
      'Tetikleyici: “Bluetooth” › aracın Bluetooth’u › “Bağlantı kesildiğinde”. (CarPlay kullanıyorsan “CarPlay › Bağlantı kesildiğinde”.)',
      '“Hemen çalıştır” seç; sorma/bildirim kapalı olsun (iOS 17+).',
      'Eylem: “Geçerli konumu al”.',
      'Eylem: “URL içeriğini al” — Yöntem POST, aşağıdaki adres.',
      'Başlıklar: Authorization = Bearer <kestirme jetonu>, Content-Type = application/json.',
      'İstek gövdesi JSON: lat = Konum › Enlem, lon = Konum › Boylam, source = shortcut.',
      'Kaydet ve bir kez elle çalıştırıp Park sekmesinde kontrol et.',
    ]),
    copyBox('Adres', url),
    copyBox('Gövde', '{"lat": <Enlem>, "lon": <Boylam>, "accuracyM": null, "source": "shortcut"}'),
    h('p', { class: 'muted small', text: 'Kestirme için sunucuda ayrı bir “shortcut” jetonu üret; telefon jetonunu paylaştırma. Ayrıntılı rehber: docs/IPHONE_KESTIRME.md' }));
}

export function openInstallGuide(): void {
  sheet('Ana ekrana ekle',
    h('p', { class: 'muted', text: 'Kabin, App Store olmadan ana ekranda uygulama gibi açılır.' }),
    steps([
      'Bu sayfayı Safari’de aç (sunucu adresinin sonuna /app/ ekle).',
      'Alttaki Paylaş düğmesine dokun.',
      '“Ana Ekrana Ekle”yi seç, adı “Kabin” bırak, “Ekle”.',
      'Ana ekrandaki Kabin simgesinden aç; eşleştirmeyi orada bir kez yap.',
    ]),
    h('p', { class: 'muted small', text: 'Ana ekrandan açılan uygulamanın kayıtları Safari’den ayrıdır; eşleştirmeyi ana ekran uygulamasında yap.' }));
}
