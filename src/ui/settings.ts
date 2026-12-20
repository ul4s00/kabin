import type { KeyValueStore } from '../core/store/kv';
import { DEFAULT_LOCATION, isDaylight, validLocation, type GeoPoint } from '../core/sun';

export type ThemePref = 'auto' | 'day' | 'night';
export type WidgetId = 'drive' | 'car' | 'media' | 'nav' | 'engine' | 'trip';

export interface WidgetPref { id: WidgetId; visible: boolean }

export interface Settings {
  theme: ThemePref;
  /** Otomatik tema için gün doğumu/batımı hesabında kullanılan konum */
  location: GeoPoint;
  voiceReplies: boolean;
  reduceMotion: boolean;
  paint: string;
  serverUrl: string;
  widgets: WidgetPref[];
}

export const PAINTS: ReadonlyArray<{ id: string; label: string; color: string }> = [
  { id: 'red', label: 'Kırmızı', color: '#B3261E' },
  { id: 'white', label: 'Beyaz', color: '#E6E8EA' },
  { id: 'black', label: 'Siyah', color: '#2A2D31' },
  { id: 'grey', label: 'Gri', color: '#7D848B' },
  { id: 'yellow', label: 'Sarı', color: '#E0B12E' },
  { id: 'blue', label: 'Mavi', color: '#2F5D8C' },
];

export const WIDGET_LABELS: Readonly<Record<WidgetId, string>> = {
  drive: 'Sürüş', car: 'Araç', media: 'Medya', nav: 'Navigasyon', engine: 'Motor', trip: 'Yolculuk',
};

export const DEFAULT_SETTINGS: Settings = {
  theme: 'auto',
  location: { ...DEFAULT_LOCATION },
  voiceReplies: true,
  reduceMotion: false,
  paint: 'red',
  serverUrl: '',
  widgets: (['drive', 'car', 'media', 'nav', 'engine', 'trip'] as WidgetId[]).map((id) => ({ id, visible: true })),
};

export function loadSettings(kv: KeyValueStore): Settings {
  const saved = kv.get<Partial<Settings>>('settings', {});
  const merged: Settings = { ...DEFAULT_SETTINGS, ...saved };
  // Yeni eklenen widget'lar eski kayıtta yoksa sona ekle
  const ids = new Set(merged.widgets.map((w) => w.id));
  for (const w of DEFAULT_SETTINGS.widgets) if (!ids.has(w.id)) merged.widgets.push({ ...w });
  merged.widgets = merged.widgets.filter((w) => w.id in WIDGET_LABELS);
  if (!validLocation(merged.location)) merged.location = { ...DEFAULT_LOCATION };
  return merged;
}

/**
 * Gece teması mı? Öncelik: elle seçilen tema → ünitenin gece sinyali (far /
 * ünite gece modu, köprüden) → konuma göre gün doğumu/batımı.
 */
export function isNight(s: Settings, now: Date, nativeNight: boolean | null = null): boolean {
  if (s.theme !== 'auto') return s.theme === 'night';
  if (nativeNight !== null) return nativeNight;
  return !isDaylight(now.getTime(), s.location);
}
