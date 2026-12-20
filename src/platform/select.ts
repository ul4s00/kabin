import { AndroidBridge, detectAndroid, type BridgeHost } from './AndroidBridge';
import type { PlatformBridge } from './PlatformBridge';
import { WebMockBridge } from './WebMockBridge';

export interface PlatformChoice {
  bridge: PlatformBridge;
  /** Android kabuğundaysa köprü; tarayıcıda null */
  android: AndroidBridge | null;
}

/**
 * Platformu otomatik seçer: `window.KabinAndroid` varsa ve sürümü uyuyorsa
 * Android köprüsü, yoksa tarayıcı taklidi. Veri kaynağı seçimi (gerçek/sim)
 * KabinApp'tedir; `?source=sim` ile Android'de de simülasyon zorlanabilir.
 */
export function selectPlatform(host: BridgeHost, notify: (msg: string) => void): PlatformChoice {
  const api = detectAndroid(host);
  if (api) {
    const android = new AndroidBridge(api, host);
    return { bridge: android, android };
  }
  return { bridge: new WebMockBridge(notify), android: null };
}
