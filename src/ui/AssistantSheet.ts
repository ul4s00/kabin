import { button, h, icon, setText } from './dom';
import type { KabinApp } from './KabinApp';
import { SpeechIO } from './speech';

/** Sürüşte de tek dokunuşla sorulabilen hazır komutlar. */
const QUICK = ['Araç durumu', 'Motor sıcaklığı', 'Yakıt tüketimi', 'Arıza var mı', 'Eve git', 'Sonraki şarkı'];
const AUTO_CLOSE_MS = 9000;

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
  private readonly speech = new SpeechIO();
  private closeTimer = 0;
  /** Her dinleme/soru yeni bir oturumdur; eski oturumun geç gelen hatası yenisini ezmez. */
  private session = 0;

  constructor(private readonly app: KabinApp, host: HTMLElement) {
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
      setText(this.meta, this.app.driving ? 'Mikrofon yok · hazır komutlardan seç' : 'Mikrofon yok · seç ya da yaz');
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
    const r = await this.app.ask(text);
    if (id !== this.session) return;
    this.sheet.dataset.state = 'reply';
    setText(this.reply, r.text);
    setText(this.meta, r.provider === 'server' ? 'Sunucu yanıtı' : r.provider === 'offline' ? 'Cihazda yanıtlandı · çevrimdışı çalışır' : 'Asistan');
    if (this.app.settings.voiceReplies) this.speech.speak(r.text);
    this.closeTimer = window.setTimeout(() => this.close(), AUTO_CLOSE_MS);
  }
}
