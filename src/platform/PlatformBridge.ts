import type { MediaCommand } from '../core/assistant/types';
import type { Unsubscribe } from '../core/types';

/**
 * Arayüz ile işletim sistemi arasındaki köprü. Tarayıcıda WebMockBridge,
 * Android'de Kotlin kabuğunun WebView'e eklediği `KabinAndroid` nesnesi
 * (Aşama 1) bu sözleşmeyi uygular. Arayüz hiçbir zaman doğrudan Android'e
 * dokunmaz; böylece kafa ünitesi ve tarayıcı aynı kodu çalıştırır.
 */
export interface AppEntry {
  id: string;            // Android paket adı (ör. com.spotify.music)
  label: string;
  /** Kafa ünitesinin kendi uygulaması mı (radyo, BT telefon, fabrika ayarları…) */
  system: boolean;
  color: string;
  glyph: string;         // simge yerine kısa harf/emoji değil; 1-2 harf
}

export interface NavTarget { id: string; label: string }

export interface MediaState {
  title: string;
  artist: string;
  source: string;
  playing: boolean;
  positionS: number;
  durationS: number;
}

export interface PlatformBridge {
  readonly kind: 'web-mock' | 'android';
  listApps(): Promise<AppEntry[]>;
  launchApp(id: string): Promise<boolean>;
  /** Yüklü navigasyon uygulamaları (Yandex, Google Haritalar, Waze…) */
  navTargets(): Promise<NavTarget[]>;
  navigate(destination: string, targetId?: string): Promise<boolean>;
  media(): MediaState | null;
  mediaCommand(cmd: MediaCommand): void;
  onMedia(fn: (m: MediaState | null) => void): Unsubscribe;
  online(): boolean;
}
