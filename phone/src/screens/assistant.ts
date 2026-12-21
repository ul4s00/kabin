/**
 * Asistan: iPhone kafa ünitesinin mikrofonu olur. Soru sesle (Web Speech,
 * tr-TR; yoksa klavye/dikte) sorulur, araç verisi soruları telefonda, diğerleri
 * sunucudaki yapay zekâda yanıtlanır. "Kafa ünitesinde seslendir" yanıtı
 * ünitede okutur. Ekran bir kez kurulur; uygulamanın yenilemesi sohbeti bozmaz.
 */
import { describeDtc } from '../../../src/core/dtc/dtcDb';
import { f0 } from '../../../src/ui/format';
import { SpeechIO } from '../../../src/ui/speech';
import { Conversation } from '../assistant/conversation';
import type { Ctx } from '../context';
import { relativeTime } from '../format';
import { icon } from '../icons';
import { browserStore, MemoryStringStore } from '../storage';
import { btn, h, toast } from '../ui';
import { assistantBubble, thinkingBubble, userBubble, type BubbleActions } from './assistantBubble';

const SUGGESTIONS = [
  'Araç durumu nasıl?', 'Yağ değişimine kaç km kaldı?', 'Son yolculuğum nasıldı?',
  'P0299 ne demek?', 'Arabayı nereye park ettim?', 'Uzun yola çıkmadan nelere bakmalıyım?',
];
const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'Mikrofon izni verilmedi. iPhone Ayarlar → Safari → Mikrofon’dan izin ver.',
  'service-not-allowed': 'Bu modda ses tanıma kullanılamıyor; klavyedeki mikrofonla dikte edebilirsin.',
  'no-speech': 'Duyamadım, tekrar dener misin?',
  network: 'Ses tanıma için internet gerekli.',
  'audio-capture': 'Mikrofona erişilemedi.',
};

class AssistantView {
  readonly el: HTMLElement;
  private ctx: Ctx;
  private readonly conv: Conversation;
  private readonly speech = new SpeechIO();
  private readonly ctxCard = h('section', { class: 'as-ctx' });
  private readonly chat = h('div', { class: 'chat', attrs: { role: 'log', 'aria-live': 'polite', 'aria-label': 'Sohbet' } });
  private readonly input = h('input', {
    class: 'cmp-input',
    attrs: { type: 'text', enterkeyhint: 'send', autocomplete: 'off', autocapitalize: 'sentences', placeholder: 'Bir şey sor…', 'aria-label': 'Asistana yaz', maxlength: '1000' },
  });
  private readonly mic: HTMLButtonElement | null;
  private readonly hint = h('span', { class: 'cmp-hint' });
  private readonly relaySwitch: HTMLButtonElement;
  private readonly newChat: HTMLButtonElement;
  private listening = false;
  private interim = '';
  private shown = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.conv = new Conversation({ backend: () => this.ctx.backend, state: () => this.ctx.state, store: ctx.demo ? new MemoryStringStore() : browserStore() });
    this.conv.onChange(() => this.renderChat());
    this.mic = this.speech.canListen
      ? h('button', { class: 'mic-btn', attrs: { type: 'button', 'aria-label': 'Sesle sor' }, on: { click: () => void this.toggleListen() } }, icon('mic'))
      : null;
    this.relaySwitch = h('button', {
      class: 'tg', attrs: { type: 'button', role: 'switch', 'aria-label': 'Kafa ünitesinde seslendir' },
      on: { click: () => { this.conv.setAutoRelay(!this.conv.autoRelay); this.renderTools(); } },
    }, h('span', { class: 'tg-knob' }));
    this.newChat = btn('Yeni sohbet', () => { this.speech.cancel(); this.conv.reset(); this.input.focus(); }, { icon: 'compose', cls: 'ghost small new-chat' });
    const form = h('form', { class: 'cmp', on: { submit: (e) => { e.preventDefault(); this.submit(); } } },
      this.input, h('button', { class: 'cmp-send', attrs: { type: 'submit', 'aria-label': 'Gönder' } }, icon('send')));
    this.input.addEventListener('input', () => form.classList.toggle('has-text', this.input.value.trim() !== ''));
    const head = h('header', { class: 'page-head' }, h('h1', { text: 'Asistan' }),
      h('div', { class: 'as-sub' }, h('p', { class: 'page-sub', text: 'Sesle ya da yazarak sor' }), this.newChat));
    const composer = h('div', { class: 'composer' },
      h('div', { class: 'cmp-row' }, form, this.mic),
      h('div', { class: 'cmp-foot' },
        h('label', { class: 'relay-toggle' }, this.relaySwitch, h('span', { text: 'Ünitede seslendir' })), this.hint));
    this.el = h('div', { class: 'screen assistant' }, head, this.ctxCard, this.chat, composer);
    this.el.addEventListener('animationend', () => this.el.classList.remove('enter'));
  }

  mount(ctx: Ctx): HTMLElement {
    this.ctx = ctx;
    this.renderContext();
    this.renderChat();
    return this.el;
  }

  private actions: BubbleActions = {
    relay: (id) => void this.conv.relay(id),
    speak: (text) => this.speech.speak(text),
    askServer: (id) => {
      const i = this.conv.messages.findIndex((m) => m.id === id);
      const q = this.conv.messages.slice(0, i).reverse().find((m) => m.role === 'user');
      if (q) void this.conv.ask(q.text, true);
    },
    retry: (q) => void this.conv.ask(q, true),
    settings: () => this.ctx.go('settings'),
    canSpeak: this.speech.canSpeak,
  };

  /** Asistanın bildiği araç kaydı: durum, yaş, kaynak. */
  private renderContext(): void {
    const s = this.ctx.state.snapshot.value?.data ?? null;
    const sim = this.ctx.state.origin === 'sim';
    let title = 'Araç verisi yok';
    let sub = 'Genel sorular yine de yanıtlanır';
    if (s) {
      title = `${s.ignitionOn ? 'Kontak açık' : 'Kontak kapalı'} · ${relativeTime(s.at, this.ctx.now)}`;
      const parts = [sim ? 'Simülasyon verisi' : 'Araç verisi'];
      if (s.odometerKm !== null) parts.push(`${f0(s.odometerKm)} km`);
      if (s.dtcs.length) parts.push(`${s.dtcs.length} arıza kodu${s.dtcs.some((c) => describeDtc(c).severity === 'critical') ? ' (ciddi)' : ''}`);
      sub = parts.join(' · ');
    }
    this.ctxCard.className = `as-ctx${sim ? ' sim' : ''}`;
    this.ctxCard.replaceChildren(
      h('span', { class: 'as-ctx-ico' }, icon(sim ? 'sim' : 'car', 'ico sm')),
      h('div', { class: 'as-ctx-text' }, h('strong', { text: title }), h('span', { text: sub })),
      h('span', { class: 'as-ctx-tag', text: 'Bağlam' }));
  }

  private renderTools(): void {
    const on = this.conv.autoRelay;
    this.relaySwitch.classList.toggle('on', on);
    this.relaySwitch.setAttribute('aria-checked', String(on));
    this.newChat.hidden = this.conv.messages.length === 0;
    let hint = this.mic ? 'Dokun ve konuş' : 'Klavyeden dikte edebilirsin';
    if (this.listening) hint = 'Dinliyorum…';
    else if (on) hint = 'Kontak açıkken okunur';
    this.hint.textContent = hint;
    this.mic?.classList.toggle('on', this.listening);
    this.mic?.replaceChildren(icon(this.listening ? 'stop' : 'mic'));
    this.mic?.setAttribute('aria-label', this.listening ? 'Dinlemeyi durdur' : 'Sesle sor');
  }

  private renderChat(): void {
    this.renderTools();
    const { messages, busy } = this.conv;
    const items: HTMLElement[] = [];
    if (messages.length === 0 && !this.listening) {
      items.push(h('div', { class: 'as-hello' },
        this.mic
          ? h('button', { class: 'as-orb', attrs: { type: 'button', 'aria-label': 'Sesle sor' }, on: { click: () => void this.toggleListen() } }, icon('mic'))
          : h('div', { class: 'as-orb', attrs: { 'aria-hidden': 'true' } }, icon('sparkle')),
        h('h2', { text: 'Kabin’e sor' }),
        h('p', { text: 'Aracının son verileri, arıza kodları ve bakım geçmişiyle kısa yanıt verir. İstersen yanıtı kafa ünitesi okur.' }),
        h('div', { class: 'suggest' }, ...SUGGESTIONS.map((q) =>
          h('button', { class: 'suggest-btn', attrs: { type: 'button' }, on: { click: () => void this.conv.ask(q) } }, h('span', { text: q }))))));
    }
    for (const m of messages) items.push(m.role === 'user' ? userBubble(m.text) : assistantBubble(m, this.actions));
    if (this.listening) items.push(userBubble(this.interim || 'Dinliyorum…', true));
    if (busy) items.push(thinkingBubble());
    // Sona yakınken büyüyen son balon (ör. "Kafa ünitesinde okundu") da görünür kalsın.
    const doc = document.documentElement;
    const atEnd = window.innerHeight + window.scrollY >= doc.scrollHeight - 96;
    this.chat.replaceChildren(...items);
    const count = items.length;
    if ((count !== this.shown || atEnd) && this.el.isConnected && doc.scrollHeight > window.innerHeight) {
      requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }));
    }
    this.shown = count;
  }

  private submit(): void {
    const text = this.input.value.trim();
    if (!text || this.conv.busy) return;
    this.input.value = '';
    this.input.form?.classList.remove('has-text');
    this.input.blur();
    void this.conv.ask(text);
  }

  private async toggleListen(): Promise<void> {
    if (this.listening) { this.speech.cancel(); return; }
    if (this.conv.busy) return;
    this.listening = true;
    this.interim = '';
    this.renderChat();
    try {
      const text = await this.speech.listen((t) => { this.interim = t; this.renderChat(); });
      this.listening = false;
      void this.conv.ask(text);
    } catch (e) {
      this.listening = false;
      this.renderChat();
      const code = e instanceof Error ? e.message : '';
      if (code !== 'aborted') toast(SPEECH_ERRORS[code] ?? 'Ses tanınamadı; yazarak da sorabilirsin.', 'warn');
    }
  }
}

let view: AssistantView | null = null;

export function renderAssistant(ctx: Ctx): HTMLElement {
  view ??= new AssistantView(ctx);
  return view.mount(ctx);
}
