import { describeDtc } from '../dtc/dtcDb';
import type { DueInfo } from '../maintenance/maintenance';
import type { TripRecord } from '../trip/TripComputer';
import { normalizeTr } from './normalize';
import { n0, n1, say, whenText, type Rule, type RuleResult } from './ruleKit';
import type { AssistantContext } from './types';

/**
 * Araç kayıtlarına dayalı ek çevrimdışı niyetler: arıza kodu açıklama,
 * son yolculuk, yolculuk geçmişinde yakıt, bakıma kalan, park yeri.
 * Hepsi yalnızca okur; veri cihazdan çıkmaz.
 */

const DAY = 86_400_000;
const HISTORY_TRIPS = 10;

/** Konuşmadaki kelime → bakım kalemi kimliği (src/core/maintenance varsayılanları) */
const ITEM_WORDS: ReadonlyArray<[RegExp, string]> = [
  [/\b(mazot|yakit|dizel) filtre/, 'fuel-filter'],
  [/\bhava filtre/, 'air-filter'],
  [/\b(polen|kabin) filtre/, 'cabin-filter'],
  [/\b(fren|hidrolik)/, 'brake-fluid'],
  [/\btriger/, 'timing-belt'],
  [/\byag/, 'oil'],
];

function pickItem(text: string, list: DueInfo[]): DueInfo | null {
  for (const [re, id] of ITEM_WORDS) {
    if (!re.test(text)) continue;
    const word = text.match(re)?.[0] ?? '';
    return list.find((d) => d.item.id === id) ?? list.find((d) => normalizeTr(d.item.title).includes(word)) ?? null;
  }
  const known = list.filter((d) => d.state !== 'unknown');
  return known.find((d) => d.kmLeft !== null) ?? known[0] ?? null;
}

function leftText(d: DueInfo): RuleResult {
  const t = d.item.title;
  if (d.state === 'unknown') return say(`${t} için son değişim kaydı yok. Park hâlindeyken bakım ekranından girebilirsin.`);
  const parts: string[] = [];
  if (d.kmLeft !== null) parts.push(d.kmLeft <= 0 ? `${n0(-d.kmLeft)} km geçti` : `yaklaşık ${n0(d.kmLeft)} km kaldı`);
  if (d.daysLeft !== null) parts.push(d.daysLeft <= 0 ? `${n0(-d.daysLeft)} gün geçti` : `${n0(d.daysLeft)} gün kaldı`);
  const tail = d.state === 'due' ? ' Değiştirme zamanı geldi.' : d.state === 'soon' ? ' Yaklaşıyor, randevu almakta fayda var.' : '';
  return say(`${t}: ${parts.join(', ')}.${tail}`);
}

function tripSummary(t: TripRecord, now: Date): string {
  const fuel = t.avgL100 !== null ? `, ortalama ${n1(t.avgL100)} litre/100 km` : '';
  return `Son yolculuk ${whenText(t.endedAt, now)} bitti: ${n1(t.distanceKm)} km, ${n0(t.durationS / 60)} dakika${fuel}.`;
}

/** Yakıt verisi olan yolculuklarda mesafe ağırlıklı ortalama. */
export function averageL100(trips: TripRecord[]): { km: number; l100: number; count: number } | null {
  const ok = trips.filter((t) => t.fuelMethod !== 'none' && t.distanceKm > 0);
  const km = ok.reduce((a, t) => a + t.distanceKm, 0);
  const fuel = ok.reduce((a, t) => a + t.fuelL, 0);
  if (ok.length === 0 || km < 1) return null;
  return { km, l100: (fuel / km) * 100, count: ok.length };
}

function trips(ctx: AssistantContext): TripRecord[] {
  return ctx.trips?.() ?? [];
}

export const DATA_RULES: Rule[] = [
  {
    intent: 'dtc.explain', pattern: /\b([pcbu]) ?([0-9][0-9a-f]{3})\b|\b(ariza|hata) kod\w*\b.*\b(ne demek|acikla|anlami|nedir|ne anlama)/,
    handle: async (m, ctx) => {
      const codes = m[1] ? [`${m[1]}${m[2]}`.toUpperCase()] : (await ctx.dtcs()).slice(0, 2);
      if (codes.length === 0) return say('Kayıtlı arıza kodu yok. Bir kodu sormak için örneğin "P0299 ne demek" diyebilirsin.');
      const text = codes.map((c) => {
        const d = describeDtc(c);
        return `${d.code}: ${d.title}, ${d.system.toLocaleLowerCase('tr-TR')}. ${d.advice}`;
      }).join(' ');
      return say(text);
    },
  },
  {
    intent: 'fuel.history',
    pattern: /\b(genel|toplam|son \d* ?yolculuklar\w*|haftalik|aylik|bu hafta|bu ay|gecen hafta|tum yolculuk\w*)\b.*\b(yakit|tuketim|ortalama|yakt\w*)|\b(yakit|tuketim|ortalama)\w*\b.*\b(genel|son yolculuklar\w*|haftalik|aylik|bu hafta\w*|bu ay\w*)\b/,
    handle: (m, ctx) => {
      const all = trips(ctx);
      const text = m[0];
      const now = ctx.now().getTime();
      const days = /hafta/.test(text) ? 7 : /\bay/.test(text) ? 30 : null;
      const list = days !== null ? all.filter((t) => now - t.endedAt <= days * DAY) : all.slice(0, HISTORY_TRIPS);
      const avg = averageL100(list);
      if (!avg) return say(all.length === 0 ? 'Kayıtlı yolculuk yok.' : 'Bu dönemde yakıt verisi olan yolculuk yok.');
      const span = days === 7 ? 'Son 7 günde' : days === 30 ? 'Son 30 günde' : `Son ${avg.count} yolculukta`;
      return say(`${span} ${n0(avg.km)} km yol, ortalama ${n1(avg.l100)} litre/100 km.`);
    },
  },
  {
    intent: 'trip.last', pattern: /\b(son|onceki|en son|gecen) (yolculu\w*|seyahat\w*|surus\w*)/,
    handle: (_m, ctx) => {
      const t = trips(ctx)[0];
      return t ? say(tripSummary(t, ctx.now())) : say('Kayıtlı yolculuk yok.');
    },
  },
  {
    intent: 'maintenance.left',
    pattern: /\b(bakim|yag|servis|triger|filtre|hidrolik)\w*\b.*\b(kac|ne kadar|kaldi|ne zaman|zamani)\b|\b(kac km|kac kilometre|ne kadar)\b.*\b(bakim|yag|servis|triger|filtre)/,
    handle: (_m, ctx, original) => {
      const list = ctx.maintenance();
      const d = pickItem(normalizeTr(original), list);
      if (!d) return say('Bakım kayıtları eksik. Park hâlindeyken bakım ekranından son bakım bilgilerini gir.');
      return leftText(d);
    },
  },
  {
    intent: 'park.where', pattern: /\b(nereye park|park (yeri\w*|ettigim\w*|konum\w*)|(araba|arac)\w* nerede)/,
    handle: async (_m, ctx) => {
      const p = ctx.parking ? await ctx.parking() : null;
      if (!p) return say('Kayıtlı park konumu yok.');
      const note = p.note ? ` Not: ${p.note}.` : '';
      const coords = `${p.lat.toFixed(4).replace('.', ',')} kuzey, ${p.lon.toFixed(4).replace('.', ',')} doğu`;
      return say(`Araç ${whenText(p.at, ctx.now())} park edildi.${note} Konum ${coords}. Yol tarifi için Kabin uygulamasındaki Park sekmesini açabilirsin.`);
    },
  },
];

/** Şu an süren yolculuk yoksa yakıt sorusuna son yolculuktan yanıt. */
export function lastTripFuel(ctx: AssistantContext): RuleResult | null {
  const t = trips(ctx).find((x) => x.avgL100 !== null);
  if (!t || t.avgL100 === null) return null;
  return say(`Şu an süren yolculuk yok. Son yolculukta ortalama ${n1(t.avgL100)} litre/100 km yaktı (${n1(t.distanceKm)} km).`);
}
