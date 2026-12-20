/** Telefon arayüzüne özgü biçimlendirme (sayılar kafa ünitesiyle ortak: src/ui/format). */
import { DASH, f0, f1 } from '../../src/ui/format';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function hhmm(ms: number): string {
  return new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

/** "az önce", "12 dk önce", "3 sa önce", "dün 18:40", "12 Ara 09:15" */
export function relativeTime(ms: number, now: number): string {
  const diff = now - ms;
  if (diff < 0 && diff > -MIN) return 'az önce';
  if (diff < 0) return dayTime(ms);
  if (diff < MIN) return 'az önce';
  if (diff < HOUR) return `${Math.floor(diff / MIN)} dk önce`;
  if (diff < 12 * HOUR || (diff < DAY && sameDay(new Date(ms), new Date(now)))) return `${Math.floor(diff / HOUR)} sa önce`;
  const y = new Date(now - DAY);
  if (sameDay(new Date(ms), y)) return `dün ${hhmm(ms)}`;
  return dayTime(ms);
}

/** "12 Ara 09:15" */
export function dayTime(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${hhmm(ms)}`;
}

/** "12 Ara" */
export function dayShort(ms: number): string {
  return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

/** Gün başlığı: "Bugün", "Dün", "18 Aralık Çarşamba" */
export function dayLabel(ms: number, now: number): string {
  const d = new Date(ms);
  if (sameDay(d, new Date(now))) return 'Bugün';
  if (sameDay(d, new Date(now - DAY))) return 'Dün';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
}

/** Yürüme uzaklığı parçaları: ["350", "m"], ["1,2", "km"] */
export function distanceParts(m: number | null): [string, string] {
  if (m === null || !isFinite(m)) return [DASH, ''];
  if (m < 1000) return [f0(Math.round(m / 10) * 10), 'm'];
  if (m < 10_000) return [f1(m / 1000), 'km'];
  return [f0(m / 1000), 'km'];
}

/** Yürüme uzaklığı: "40 m", "350 m", "1,2 km", "18 km" */
export function distanceText(m: number | null): string {
  const [n, u] = distanceParts(m);
  return u ? `${n} ${u}` : n;
}

/** Süre: "45 dk", "1 sa 05 dk" */
export function durationText(s: number): string {
  const m = Math.round(s / 60);
  if (m < 60) return `${m} dk`;
  return `${Math.floor(m / 60)} sa ${String(m % 60).padStart(2, '0')} dk`;
}

/** Büyük rakam için süre: ["27", "dk"] ya da ["1:05", "sa"] */
export function durationParts(s: number): [string, string] {
  const m = Math.round(s / 60);
  if (m < 60) return [String(m), 'dk'];
  return [`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, 'sa'];
}

/** Bakım için kalan: "1.200 km", "12 gün", "3 ay"; negatifse "… geçti" */
export function kmLeftText(km: number): string {
  return km < 0 ? `${f0(-km)} km geçti` : `${f0(km)} km kaldı`;
}

export function daysLeftText(days: number): string {
  const a = Math.abs(days);
  const unit = a >= 60 ? `${Math.round(a / 30)} ay` : `${a} gün`;
  return days < 0 ? `${unit} geçti` : `${unit} kaldı`;
}
