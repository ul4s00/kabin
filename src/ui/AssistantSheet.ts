import type { AssistantContext, ParkInfo } from '../core/assistant/types';
import { AssistantVoice, loadVoicePrefs, type NativeSpeech } from '../core/assistant/voice';
import type { AndroidBridge } from '../platform/AndroidBridge';
import type { ParkLocation, RelayMessage } from '../shared/api';
import { ServerClient } from '../sync/ServerClient';
import { relayOf } from './appWiring';
import { button, h, icon, setText } from './dom';
import type { KabinApp } from './KabinApp';
import { SpeechIO } from './speech';

/** Sürüşte de tek dokunuşla sorulabilen hazır komutlar. */
const QUICK = ['Araç durumu', 'Motor sıcaklığı', 'Yakıt tüketimi', 'Arıza var mı', 'Eve git', 'Sonraki şarkı'];
const AUTO_CLOSE_MS = 9000;
const PARK_TIMEOUT_MS = 3000;

/** Android köprüsünün TTS/tanıyıcısı (speech.* olaylarıyla). */
function nativeSpeech(a: AndroidBridge): NativeSpeech {
  return {
    speak: (t) => a.speak(t), listen: () => a.listen(),
    onResult: (fn) => a.on('speech.result', (p) => fn(p.text)), onError: (fn) => a.on('speech.error', (p) => fn(p.error)),
  };
}

/**
 * Bas-konuş asistan paneli. Ses tanıma varsa dinler; yoksa (kafa ünitesinin
 * mikrofonu bozuk) hazır komutlar ve park hâlinde klavye ile çalışır.
 */
export class AssistantSheet {
  readonly button: HTMLButtonElement;
  private readonly sheet: HTMLElement;
  private readonly you = h('div', { class: 'as-you' });
  private readonly reply = h('div', { class: 'as-reply' });
  private readonly meta = h('div', { class: 'as-meta' });
  private readonly input = h('input', { class: 'as-input', attrs: { type: 'text', placeholder: 'Sorunu yaz…', enterkeyhint: 'send', 'aria-label': 'Asistana yaz' } });
  private readonly form: HTMLFormElement;
  private readonly speech: AssistantVoice;
  private readonly server: ServerClient;
  private closeTimer = 0;
  /** Her dinleme/soru yeni bir oturumdur; eski oturumun geç gelen hatası yenisini ezmez. */
  private session = 0;

  constructor(private readonly app: KabinApp, host: HTMLElement) {
    // Seslendirme köprü varsa Android TTS ile; mikrofon ayarı varsayılan kapalı (ünitenin mikrofonu arızalı)
    this.speech = new AssistantVoice({ native: app.android ? nativeSpeech(app.android) : null, browser: new SpeechIO(), prefs: () => loadVoicePrefs(app.kv) });
    this.server = new ServerClient({ baseUrl: () => app.settings.serverUrl || null, token: () => app.deviceToken() || null, timeoutMs: PARK_TIMEOUT_MS });
    this.button = h('button', { class: 'ptt', attrs: { type: 'button', 'aria-label': 'Asistan: bas ve konuş' }, on: { click: () => this.activate() } }, icon('mic'));
    const chips = h('div', { class: 'as-chips' }, ...QUICK.map((q) => button(q, () => void this.ask(q), { cls: 'chip' })));
    this.form = h('form', { class: 'as-form needs-parked', on: { submit: (e) => { e.preventDefault(); this.submitTyped(); } } },
      this.input, button('', () => this.submitTyped(), { icon: 'check', cls: 'icon-btn', title: 'Gönder' }));
    this.sheet = h('section', { class: 'assistant', attrs: { 'aria-label': 'Asistan', 'data-open': 'false' } },
      h('div', { class: 'as-head' }, h('div', { class: 'as-orb' }), this.meta,
        button('', () => this.close(), { icon: 'close', cls: 'icon-btn', title: 'Kapat' })),
      this.you, this.reply, chips, this.form);
    host.append(this.sheet);
    app.speakHook = (t) => this.speech.speak(t);
    relayOf(app)?.messages.on((m) => this.showRelay(m));
  }

  /** iPhone'dan "ünitede seslendir" ile gelen yanıt: göster ve (ayardan bağımsız) oku. */
  private showRelay(m: RelayMessage): void {
    this.session++;
    this.speech.cancel();
    this.button.classList.remove('listening');
    this.open();
    this.sheet.dataset.state = 'reply';
    setText(this.you, m.question ? `“${m.question}”` : '');
    setText(this.reply, m.text);
    setText(this.meta, `${m.from} · telefondan`);
    this.speech.speak(m.text);
    this.closeTimer = window.setTimeout(() => this.close(), AUTO_CLOSE_MS);
  }

  /** Yolculuk geçmişi ve park yeriyle zenginleştirilmiş asistan bağlamı. */
  private context(): AssistantContext {
    const app = this.app;
    return { ...app.assistantContext(), trips: () => app.trips.list(app.origin), parking: () => this.parking() };
  }

  private async parking(): Promise<ParkInfo | null> {
    if (!this.server.configured || !this.app.bridge.online()) return null;
    try {
      const p = await this.server.request<ParkLocation>('GET', '/v1/park');
      return p ? { lat: p.lat, lon: p.lon, at: p.at, accuracyM: p.accuracyM, note: p.note } : null;
    } catch { return null; }
  }

  private open(): void {
    this.sheet.dataset.open = 'true';
    this.form.hidden = this.app.driving;
    clearTimeout(this.closeTimer);
  }

  close(): void {
    this.session++;
    this.sheet.dataset.open = 'false';
    this.sheet.dataset.state = 'idle';
    this.speech.cancel();
    this.button.classList.remove('listening');
  }

  private async activate(): Promise<void> {
    if (this.sheet.dataset.state === 'listening') { this.speech.cancel(); return; }
    this.open();
    setText(this.you, '');
    setText(this.reply, '');
    if (!this.speech.canListen) {
      setText(this.meta, this.app.driving ? 'Mikrofon kapalı · hazır komut seç ya da iPhone’dan sor' : 'Mikrofon kapalı · seç, yaz ya da iPhone’dan sor');
      if (!this.app.driving) this.input.focus();
      return;
    }
    const id = ++this.session;
    this.sheet.dataset.state = 'listening';
    this.button.classList.add('listening');
    setText(this.meta, 'Dinliyorum…');
    try {
      const text = await this.speech.listen((t) => { if (id === this.session) setText(this.you, t); });
      if (id !== this.session) return;
      this.button.classList.remove('listening');
      await this.ask(text);
    } catch {
      if (id !== this.session) return;
      this.button.classList.remove('listening');
      this.sheet.dataset.state = 'idle';
      setText(this.meta, 'Duyamadım · hazır komutlardan seçebilirsin');
    }
  }

  private submitTyped(): void {
    if (this.app.driving) { this.app.toast('Sürüşte yazı yazılamaz.', 'warn'); return; }
    const text = this.input.value.trim();
    if (!text) return;
    this.input.value = '';
    void this.ask(text);
  }

  async ask(text: string): Promise<void> {
    const id = ++this.session;
    this.speech.cancel();
    this.button.classList.remove('listening');
    this.open();
    this.sheet.dataset.state = 'thinking';
    setText(this.you, `“${text}”`);
    setText(this.reply, '…');
    setText(this.meta, 'Düşünüyorum');
    const r = await this.app.assistant.ask(text, this.context());
    for (const a of r.actions) this.app.perform(a);
    if (id !== this.session) return;
    this.sheet.dataset.state = 'reply';
    setText(this.reply, r.text);
    setText(this.meta, r.provider === 'server' ? 'Sunucu yanıtı' : r.provider === 'offline' ? 'Cihazda yanıtlandı · çevrimdışı çalışır' : 'Asistan');
    if (this.app.settings.voiceReplies) this.speech.speak(r.text);
    this.closeTimer = window.setTimeout(() => this.close(), AUTO_CLOSE_MS);
  }
}
