import { ALERTS } from '../config';
import { describeDtc } from '../dtc/dtcDb';
import { normalizeTr, stripDestinationSuffix } from './normalize';
import type { AssistantAction, AssistantContext, AssistantProvider, AssistantReply } from './types';

type Handler = (m: RegExpMatchArray, ctx: AssistantContext, original: string) => Promise<Omit<AssistantReply, 'provider' | 'intent'>> | Omit<AssistantReply, 'provider' | 'intent'>;

interface Rule { intent: string; pattern: RegExp; handle: Handler }

const say = (text: string, actions: AssistantAction[] = []) => ({ text, actions });
const n0 = (x: number) => Math.round(x).toLocaleString('tr-TR');
const n1 = (x: number) => x.toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

function noData(): ReturnType<Handler> {
  return say('Şu an araç verisi alamıyorum. OBD bağlantısını kontrol et.');
}

function coolantComment(c: number): string {
  if (c >= ALERTS.coolantHighC) return `Motor sıcaklığı ${n0(c)} derece, bu yüksek. Güvenli bir yerde dur ve göstergeyi izle; kırmızı ikaz yanarsa motoru kapat.`;
  if (c < ALERTS.coolantColdC) return `Motor sıcaklığı ${n0(c)} derece. Motor henüz ısınmadı, yüksek devirden kaçın.`;
  return `Motor sıcaklığı ${n0(c)} derece, normal aralıkta.`;
}

function batteryComment(v: number, running: boolean): string {
  if (running && v < ALERTS.batteryChargeLowV) return `Akü voltajı ${n1(v)} volt. Motor çalışırken düşük; şarj dinamosu kontrol ettirilmeli.`;
  if (!running && v < ALERTS.batteryLowV) return `Akü voltajı ${n1(v)} volt, düşük. Akü zayıflamış olabilir.`;
  if (v > ALERTS.batteryHighV) return `Akü voltajı ${n1(v)} volt, yüksek. Şarj regülatörü kontrol ettirilmeli.`;
  return `Akü voltajı ${n1(v)} volt, normal.`;
}

/** Kişisel hafıza anahtarları: konuşmadaki kelime → hafıza anahtarı */
const PLACE_KEYS: Readonly<Record<string, string>> = { ev: 'home', is: 'work', okul: 'school' };

const RULES: Rule[] = [
  {
    intent: 'help', pattern: /\b(neler yapabilirsin|yardim|ne yapabilirsin|komutlar)\b/,
    handle: () => say('Araç verilerini söyleyebilirim: motor sıcaklığı, akü, yakıt tüketimi, arıza kodları ve bakım. "Eve git" diyerek yol tarifi başlatabilir, müziği yönetebilir, gece moduna geçebilirim. "Evim Kadıköy" gibi bilgileri de hatırlarım.'),
  },
  {
    intent: 'memory.set.place', pattern: /^(?:benim )?(ev|is|okul)(?:im|um| adresim| adresi)\s+(.+)$/,
    handle: (m, ctx, original) => {
      const key = PLACE_KEYS[m[1]];
      // Orijinal (Türkçe karakterli) değeri koru
      const words = original.trim().split(/\s+/);
      const value = words.slice(-m[2].split(' ').length).join(' ').replace(/[.!?]$/, '');
      ctx.memory.set(key, value);
      return say(`Tamam, ${m[1] === 'ev' ? 'ev' : m[1] === 'is' ? 'iş' : 'okul'} adresini "${value}" olarak hatırlayacağım.`);
    },
  },
  {
    intent: 'memory.set.name', pattern: /^(?:benim )?adim\s+(.+)$/,
    handle: (_m, ctx, original) => {
      const value = original.trim().split(/\s+/).slice(-1)[0].replace(/[.!?]$/, '');
      ctx.memory.set('name', value);
      return say(`Memnun oldum ${value}.`);
    },
  },
  {
    intent: 'memory.get', pattern: /\b(evim|isim|adim) (nerede|ne|neydi|nedir)\b/,
    handle: (m, ctx) => {
      const key = m[1] === 'evim' ? 'home' : m[1] === 'isim' ? 'work' : 'name';
      const v = ctx.memory.get(key);
      return say(v ? `Kayıtlı bilgi: ${v}.` : 'Bunu henüz bana söylemedin.');
    },
  },
  {
    intent: 'nav.place', pattern: /^(eve|ise|okula) (git|gidelim|gotur|yol tarifi)/,
    handle: (m, ctx) => {
      const key = m[1] === 'eve' ? 'home' : m[1] === 'ise' ? 'work' : 'school';
      const dest = ctx.memory.get(key);
      if (!dest) return say(`Adresi bilmiyorum. Önce "${m[1] === 'eve' ? 'evim' : m[1] === 'ise' ? 'işim' : 'okulum'} …" diyerek söyle.`);
      return say(`${dest} için rota başlatıyorum.`, [{ type: 'navigate', destination: dest }]);
    },
  },
  {
    intent: 'nav.go', pattern: /^(?:navigasyon(?:u)? |rota |yol tarifi )?(.+?) (?:git|gidelim|gotur|rota olustur|yol tarifi( al| ver)?)$/,
    handle: (_m, _ctx, original) => {
      const raw = original.replace(/\s*(gidelim|git|götür|rota oluştur|yol tarifi( al| ver)?)\s*[.!]?$/i, '')
        .replace(/^(navigasyonu?|rota|yol tarifi)\s+/i, '');
      const dest = stripDestinationSuffix(raw);
      if (!dest) return say('Nereye gitmek istediğini anlayamadım.');
      return say(`${dest} için rota başlatıyorum.`, [{ type: 'navigate', destination: dest }]);
    },
  },
  {
    intent: 'media.pause', pattern: /\b(muzigi |sarkiyi )?(durdur|duraklat|sustur|kapat)\b/,
    handle: () => say('Müzik duraklatıldı.', [{ type: 'media', command: 'pause' }]),
  },
  {
    intent: 'media.next', pattern: /\b(sonraki|siradaki|gec|atla)\b/,
    handle: () => say('Sonraki parça.', [{ type: 'media', command: 'next' }]),
  },
  {
    intent: 'media.previous', pattern: /\b(onceki|geri al|basa sar)\b/,
    handle: () => say('Önceki parça.', [{ type: 'media', command: 'previous' }]),
  },
  {
    intent: 'media.play', pattern: /\b(muzik|muzigi|sarki)\b.*\b(cal|ac|baslat|devam)|^(cal|devam et)$/,
    handle: () => say('Müzik çalıyor.', [{ type: 'media', command: 'play' }]),
  },
  {
    intent: 'theme', pattern: /\b(gece|gunduz|otomatik) (moduna|temasina|modu)/,
    handle: (m) => {
      const mode = m[1] === 'gece' ? 'night' : m[1] === 'gunduz' ? 'day' : 'auto';
      return say(mode === 'night' ? 'Gece moduna geçtim.' : mode === 'day' ? 'Gündüz moduna geçtim.' : 'Tema otomatik.', [{ type: 'theme', mode }]);
    },
  },
  {
    intent: 'vehicle.coolant', pattern: /\b(motor sicakli|su sicakli|hararet|motor isi|sogutma)/,
    handle: (_m, ctx) => {
      const s = ctx.latest();
      return s?.coolantC != null ? say(coolantComment(s.coolantC)) : noData();
    },
  },
  {
    intent: 'vehicle.battery', pattern: /\b(aku|voltaj|sarj)/,
    handle: (_m, ctx) => {
      const s = ctx.latest();
      return s?.batteryV != null ? say(batteryComment(s.batteryV, (s.rpm ?? 0) > 300)) : noData();
    },
  },
  {
    intent: 'vehicle.fuel', pattern: /\b(yakit|tuketim|kac yakiyor|ortalama|mazot)/,
    handle: (_m, ctx) => {
      const t = ctx.trip();
      if (!t || t.fuelMethod === 'none') return say('Yakıt tüketimini hesaplayacak veri yok.');
      const parts: string[] = [];
      if (t.avgL100 !== null) parts.push(`Bu yolculukta ortalama ${n1(t.avgL100)} litre/100 km`);
      else parts.push(`Bu yolculukta şimdiye kadar ${n1(t.fuelL)} litre`);
      if (t.instL100 !== null) parts.push(`anlık ${n1(t.instL100)}`);
      const note = t.fuelMethod === 'maf-diesel' ? ' Bu değer hava akışından tahmin; depo doldurunca kalibre edersen daha doğru olur.' : '';
      return say(`${parts.join(', ')}.${note}`);
    },
  },
  {
    intent: 'vehicle.dtc', pattern: /\b(ariza|hata kod|motor isig|check engine)/,
    handle: async (_m, ctx) => {
      const codes = await ctx.dtcs();
      if (codes.length === 0) return say('Kayıtlı arıza kodu yok.');
      const infos = codes.map(describeDtc);
      const first = infos.slice(0, 2).map((i) => `${i.code}: ${i.title}`).join('. ');
      const critical = infos.some((i) => i.severity === 'critical');
      return say(`${codes.length} arıza kodu var. ${first}. ${critical ? 'Aralarında ciddi olan var; güvenli bir yerde durmanı öneririm.' : 'Acil görünmüyor ama servise göstermekte fayda var.'}`,
        ctx.driving() ? [] : [{ type: 'open', screen: 'diagnostics' }]);
    },
  },
  {
    intent: 'maintenance.next', pattern: /\b(bakim|yag degis|servis)/,
    handle: (_m, ctx) => {
      const list = ctx.maintenance().filter((d) => d.state !== 'unknown');
      if (list.length === 0) return say('Bakım kayıtları eksik. Park hâlindeyken bakım ekranından son bakım bilgilerini gir.');
      const d = list[0];
      if (d.state === 'due') return say(`${d.item.title} zamanı geldi.`);
      const left = d.kmLeft !== null ? `${n0(d.kmLeft)} km` : `${d.daysLeft} gün`;
      return say(`Sıradaki bakım: ${d.item.title}, yaklaşık ${left} sonra.`);
    },
  },
  {
    intent: 'vehicle.speed', pattern: /\b(kac km|hizim|hiz|devir)\b/,
    handle: (_m, ctx) => {
      const s = ctx.latest();
      if (!s) return noData();
      return say(`Hız ${n0(s.speedKmh ?? 0)} km/s, motor devri ${n0(s.rpm ?? 0)}.`);
    },
  },
  {
    intent: 'vehicle.status', pattern: /\b(arac nasil|durum|her sey yolunda|kontrol et)/,
    handle: async (_m, ctx) => {
      const s = ctx.latest();
      if (!s) return noData();
      const issues: string[] = [];
      if (s.coolantC !== null && s.coolantC >= ALERTS.coolantHighC) issues.push('motor sıcaklığı yüksek');
      if (s.batteryV !== null && (s.rpm ?? 0) > 300 && s.batteryV < ALERTS.batteryChargeLowV) issues.push('şarj voltajı düşük');
      const codes = await ctx.dtcs();
      if (codes.length > 0) issues.push(`${codes.length} arıza kodu kayıtlı`);
      return say(issues.length === 0
        ? 'Okuyabildiğim değerlere göre her şey normal görünüyor.'
        : `Dikkat: ${issues.join(', ')}.`);
    },
  },
  {
    intent: 'time', pattern: /\b(saat kac|saati soyle)\b/,
    handle: (_m, ctx) => say(`Saat ${ctx.now().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}.`),
  },
];

/**
 * İnternetsiz çalışan kural tabanlı Türkçe asistan. Araç verisi soruları her
 * zaman burada yanıtlanır (hızlı, tutarlı, veri cihazdan çıkmaz).
 */
/** Eşleşme önceliği: özel kalıplar genel kelimelerden önce denenir ("gece moduna geç" ≠ "geç"). */
const PRIORITY = [
  'help', 'memory.get', 'memory.set.place', 'memory.set.name', 'nav.place', 'theme', 'time',
  'vehicle.coolant', 'vehicle.battery', 'vehicle.fuel', 'vehicle.dtc', 'maintenance.next',
  'vehicle.status', 'vehicle.speed', 'nav.go', 'media.pause', 'media.next', 'media.previous', 'media.play',
];
RULES.sort((a, b) => PRIORITY.indexOf(a.intent) - PRIORITY.indexOf(b.intent));

export class OfflineProvider implements AssistantProvider {
  readonly id = 'offline';

  async respond(utterance: string, ctx: AssistantContext): Promise<AssistantReply | null> {
    const text = normalizeTr(utterance);
    if (!text) return null;
    for (const rule of RULES) {
      const m = text.match(rule.pattern);
      if (m) {
        const r = await rule.handle(m, ctx, utterance);
        return { ...r, provider: this.id, intent: rule.intent };
      }
    }
    return null;
  }
}

export const OFFLINE_INTENTS = RULES.map((r) => r.intent);
