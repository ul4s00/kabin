import type { AssistantAction, AssistantContext, AssistantReply } from './types';

/** Kural tabanlı asistanın ortak parçaları (OfflineProvider ve ek kural dosyaları). */
export type RuleResult = Omit<AssistantReply, 'provider' | 'intent'>;
export type Handler = (m: RegExpMatchArray, ctx: AssistantContext, original: string) => Promise<RuleResult> | RuleResult;
export interface Rule { intent: string; pattern: RegExp; handle: Handler }

export const say = (text: string, actions: AssistantAction[] = []): RuleResult => ({ text, actions });
export const n0 = (x: number): string => Math.round(x).toLocaleString('tr-TR');
export const n1 = (x: number): string => x.toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

const MIN = 60_000;
const DAY = 86_400_000;

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Sesli okunacak zaman ifadesi: "az önce", "20 dakika önce", "bugün 18:40'ta", "dün 09:15'te", "12 Aralık'ta" */
export function whenText(at: number, now: Date): string {
  const diff = now.getTime() - at;
  if (diff >= 0 && diff < 2 * MIN) return 'az önce';
  if (diff >= 0 && diff < 60 * MIN) return `${Math.floor(diff / MIN)} dakika önce`;
  const d = new Date(at);
  const hm = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const at2 = `${hm}${locativeSuffix(hm)}`;
  if (sameDay(d, now)) return `bugün ${at2}`;
  if (sameDay(d, new Date(now.getTime() - DAY))) return `dün ${at2}`;
  return `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}'${monthSuffix(d)}`;
}

/** Dakikanın (yoksa saatin) okunuşuna göre -de/-da/-te/-ta. */
function locativeSuffix(hm: string): string {
  const [h, m] = hm.split(':').map((x) => parseInt(x, 10));
  const word = m === 0 ? h : m;
  const last = word % 10;
  const tens = word % 100;
  // Okunuştaki son ünlü ve sert ünsüz: bir(de), iki(de), üç(te), dört(te), beş(te), altı(da), yedi(de), sekiz(de), dokuz(da)
  if (last === 0) {
    const t: Record<number, string> = { 0: 'da', 10: 'da', 20: 'de', 30: 'da', 40: 'ta', 50: 'de' };
    return `'${t[tens] ?? 'de'}`;
  }
  const u: Record<number, string> = { 1: 'de', 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da', 7: 'de', 8: 'de', 9: 'da' };
  return `'${u[last]}`;
}

/** "12 Aralık'ta": ay adının son hecesine göre */
function monthSuffix(d: Date): string {
  const sfx = ['ta', 'ta', 'ta', 'da', 'ta', 'da', 'da', 'ta', 'de', 'de', 'da', 'ta'];
  return sfx[d.getMonth()];
}
