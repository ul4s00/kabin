import type { KeyValueStore } from '../store/kv';
import type { Unsubscribe } from '../types';

/**
 * Asistanın ses girişi/çıkışı seçimi (DOM ve Android'e bağlı değil; uygulamalar
 * enjekte edilir). Kafa ünitesinin mikrofonu arızalı olduğu için sesle komut
 * varsayılan KAPALI; harici mikrofon takılırsa ayarlardan açılır. Seslendirme
 * Android köprüsü varsa onun TTS'iyle (`speak`), yoksa tarayıcıyla yapılır.
 */
export interface VoicePrefs {
  /** Sesle komut (mikrofon) açık mı */
  listen: boolean;
}

export const DEFAULT_VOICE_PREFS: VoicePrefs = { listen: false };
const KEY = 'assistant.voice';
export const NATIVE_LISTEN_TIMEOUT_MS = 12_000;

export function loadVoicePrefs(kv: KeyValueStore): VoicePrefs {
  const saved = kv.get<Partial<VoicePrefs>>(KEY, {});
  return { listen: saved.listen === true };
}

export function saveVoicePrefs(kv: KeyValueStore, p: VoicePrefs): void {
  kv.set(KEY, p);
}

/** Tarayıcı Web Speech sarmalayıcısı (src/ui/speech.ts → SpeechIO). */
export interface BrowserSpeech {
  readonly canListen: boolean;
  readonly canSpeak: boolean;
  listen(onInterim: (text: string) => void): Promise<string>;
  cancel(): void;
  speak(text: string): void;
}

/** Android köprüsünün ses yöntemleri (KabinAndroid.speak/listen + speech.* olayları). */
export interface NativeSpeech {
  speak(text: string): void;
  listen(): void;
  onResult(fn: (text: string) => void): Unsubscribe;
  onError(fn: (error: string) => void): Unsubscribe;
}

export class AssistantVoice {
  private pending: { reject: (e: Error) => void; done: () => void } | null = null;

  constructor(private readonly o: {
    native: NativeSpeech | null;
    browser: BrowserSpeech;
    prefs: () => VoicePrefs;
    timeoutMs?: number;
  }) {}

  /** Seslendirmeyi kim yapıyor */
  get speaker(): 'native' | 'browser' | 'none' {
    if (this.o.native) return 'native';
    return this.o.browser.canSpeak ? 'browser' : 'none';
  }

  /** Ayar açık VE bir tanıyıcı (köprü ya da tarayıcı) varsa dinlenebilir. */
  get canListen(): boolean {
    return this.o.prefs().listen && (this.o.native !== null || this.o.browser.canListen);
  }

  speak(text: string): void {
    if (this.o.native) this.o.native.speak(text);
    else this.o.browser.speak(text);
  }

  listen(onInterim: (text: string) => void): Promise<string> {
    if (!this.o.prefs().listen) return Promise.reject(new Error('disabled'));
    if (!this.o.native) return this.o.browser.listen(onInterim);
    this.cancel();
    const native = this.o.native;
    return new Promise<string>((resolve, reject) => {
      const subs: Unsubscribe[] = [];
      const done = () => { clearTimeout(timer); subs.forEach((u) => u()); this.pending = null; };
      const timer = setTimeout(() => { done(); reject(new Error('timeout')); }, this.o.timeoutMs ?? NATIVE_LISTEN_TIMEOUT_MS);
      subs.push(native.onResult((text) => {
        done();
        if (text.trim()) { onInterim(text); resolve(text); } else reject(new Error('no-match'));
      }));
      subs.push(native.onError((e) => { done(); reject(new Error(e)); }));
      this.pending = { reject, done };
      native.listen();
    });
  }

  cancel(): void {
    this.o.browser.cancel();
    const p = this.pending;
    if (p) { p.done(); p.reject(new Error('aborted')); }
  }
}
