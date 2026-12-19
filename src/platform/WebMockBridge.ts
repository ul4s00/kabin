import type { MediaCommand } from '../core/assistant/types';
import { Emitter } from '../core/events';
import type { AppEntry, MediaState, NavTarget, PlatformBridge } from './PlatformBridge';

const APPS: AppEntry[] = [
  { id: 'system.radio', label: 'Radyo', system: true, color: '#5B6770', glyph: 'FM' },
  { id: 'system.bt-phone', label: 'Telefon (BT)', system: true, color: '#5B6770', glyph: 'BT' },
  { id: 'system.music', label: 'Müzik (USB)', system: true, color: '#5B6770', glyph: 'US' },
  { id: 'system.settings', label: 'Ünite ayarları', system: true, color: '#5B6770', glyph: 'AY' },
  { id: 'system.camera', label: 'Geri görüş', system: true, color: '#5B6770', glyph: 'KM' },
  { id: 'system.files', label: 'Dosyalar', system: true, color: '#5B6770', glyph: 'DS' },
  { id: 'ru.yandex.yandexnavi', label: 'Yandex Navigasyon', system: false, color: '#C9473B', glyph: 'YN' },
  { id: 'com.google.android.apps.maps', label: 'Haritalar', system: false, color: '#3A7D5C', glyph: 'HR' },
  { id: 'com.spotify.music', label: 'Spotify', system: false, color: '#2E8B57', glyph: 'SP' },
  { id: 'com.google.android.apps.youtube.music', label: 'YouTube Music', system: false, color: '#A33A3A', glyph: 'YM' },
  { id: 'com.android.chrome', label: 'Tarayıcı', system: false, color: '#3F6EA8', glyph: 'TR' },
];

const PLAYLIST = [
  { title: 'Gece Sürüşü', artist: 'Örnek Sanatçı', durationS: 214 },
  { title: 'Sahil Yolu', artist: 'Örnek Grup', durationS: 187 },
  { title: 'Grafit', artist: 'Deneme Kayıt', durationS: 242 },
];

/**
 * Tarayıcı için sahte platform. Uygulama açma ve rota başlatma gerçekten
 * yapılmaz; ne olacağı bildirilir. Medya, ilerleyen sahte bir çalardır.
 */
export class WebMockBridge implements PlatformBridge {
  readonly kind = 'web-mock' as const;
  private readonly mediaChanges = new Emitter<MediaState | null>();
  private index = 0;
  private state: MediaState;
  private lastTick = Date.now();

  constructor(private readonly notify: (msg: string) => void) {
    const t = PLAYLIST[0];
    this.state = { ...t, source: 'Örnek medya', playing: false, positionS: 0 };
    setInterval(() => this.tick(), 1000);
  }

  async listApps(): Promise<AppEntry[]> { return APPS; }

  async launchApp(id: string): Promise<boolean> {
    const app = APPS.find((a) => a.id === id);
    this.notify(`Android'de "${app?.label ?? id}" açılacak (tarayıcıda simülasyon).`);
    return true;
  }

  async navTargets(): Promise<NavTarget[]> {
    return [
      { id: 'ru.yandex.yandexnavi', label: 'Yandex Navigasyon' },
      { id: 'com.google.android.apps.maps', label: 'Haritalar' },
    ];
  }

  async navigate(destination: string, targetId?: string): Promise<boolean> {
    const label = targetId === 'com.google.android.apps.maps' ? 'Haritalar' : 'Yandex Navigasyon';
    this.notify(`Rota: "${destination}" → ${label} (tarayıcıda simülasyon).`);
    return true;
  }

  media(): MediaState { return { ...this.state }; }

  mediaCommand(cmd: MediaCommand): void {
    if (cmd === 'play') this.state.playing = true;
    if (cmd === 'pause') this.state.playing = false;
    if (cmd === 'next' || cmd === 'previous') {
      const n = PLAYLIST.length;
      this.index = (this.index + (cmd === 'next' ? 1 : n - 1)) % n;
      this.state = { ...PLAYLIST[this.index], source: this.state.source, playing: this.state.playing, positionS: 0 };
    }
    this.mediaChanges.emit(this.media());
  }

  onMedia(fn: (m: MediaState | null) => void) { return this.mediaChanges.on(fn); }

  online(): boolean { return typeof navigator === 'undefined' ? true : navigator.onLine; }

  private tick(): void {
    const now = Date.now();
    const dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (!this.state.playing) return;
    this.state.positionS += dt;
    if (this.state.positionS >= this.state.durationS) { this.mediaCommand('next'); return; }
    this.mediaChanges.emit(this.media());
  }
}
