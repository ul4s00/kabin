/** Ekranların uygulamadan aldığı bağlam. */
import type { Backend } from './backend';
import type { LatLon } from './geo';
import type { Prefs } from './prefs';
import type { AppState } from './state';

export type TabId = 'status' | 'park' | 'assistant' | 'trips' | 'maintenance' | 'settings';

export interface PhonePos extends LatLon {
  accuracyM: number | null;
  at: number;
}

export interface Ctx {
  readonly state: AppState;
  readonly prefs: Prefs;
  readonly backend: Backend;
  readonly demo: boolean;
  readonly now: number;
  readonly phonePos: PhonePos | null;
  refresh(): Promise<void>;
  rerender(): void;
  go(tab: TabId): void;
  /** Ayarları kaydeder, istemciyi yeniden kurar ve veriyi tazeler. */
  updatePrefs(p: Partial<Prefs>): void;
  /** Telefonun konumunu ister (örnek modda sabit konum). */
  locate(): Promise<PhonePos>;
  logout(): void;
}

export const TABS: ReadonlyArray<{ id: TabId; label: string; icon: 'gauge' | 'pin' | 'mic' | 'route' | 'wrench' | 'settings' }> = [
  { id: 'status', label: 'Durum', icon: 'gauge' },
  { id: 'park', label: 'Park', icon: 'pin' },
  { id: 'assistant', label: 'Asistan', icon: 'mic' },
  { id: 'trips', label: 'Yolculuk', icon: 'route' },
  { id: 'maintenance', label: 'Bakım', icon: 'wrench' },
  { id: 'settings', label: 'Ayarlar', icon: 'settings' },
];

export function isTab(x: string): x is TabId {
  return TABS.some((t) => t.id === x);
}
