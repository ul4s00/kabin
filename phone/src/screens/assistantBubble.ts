/** Asistan sohbet balonları: soru, yanıt (kaynak, eylemler, ünitede seslendirme durumu), hata, düşünüyor. */
import type { ChatMsg, RelayState } from '../assistant/conversation';
import { hhmm } from '../format';
import { icon, type PhoneIcon } from '../icons';
import { h } from '../ui';

export interface BubbleActions {
  relay(id: string): void;
  speak(text: string): void;
  /** Telefonda yanıtlanan soruyu yapay zekâya da sor (yanıtın kimliği) */
  askServer(id: string): void;
  retry(question: string): void;
  settings(): void;
  canSpeak: boolean;
}

const SOURCE: Record<string, { label: string; ic: PhoneIcon }> = {
  ai: { label: 'Yapay zekâ', ic: 'sparkle' },
  local: { label: 'Telefonda yanıtlandı', ic: 'check' },
  demo: { label: 'Örnek yanıt', ic: 'sparkle' },
};

const RELAY_TEXT: Record<RelayState, { text: string; tone: string }> = {
  sending: { text: 'Üniteye gönderiliyor…', tone: 'muted' },
  queued: { text: 'Ünite kuyruğunda · kontak açıkken okunur', tone: 'muted' },
  delivered: { text: 'Kafa ünitesinde okundu', tone: 'ok' },
  expired: { text: 'Ünite almadı (kontak kapalı ya da çevrimdışı)', tone: 'warn' },
  failed: { text: 'Üniteye gönderilemedi', tone: 'warn' },
};

function pill(text: string, ic: PhoneIcon, onClick: () => void, cls = '', disabled = false): HTMLButtonElement {
  const b = h('button', { class: `pill-btn ${cls}`.trim(), attrs: { type: 'button' }, on: { click: onClick } }, icon(ic, 'ico sm'), h('span', { text }));
  b.disabled = disabled;
  return b;
}

function iconPill(label: string, ic: PhoneIcon, onClick: () => void): HTMLButtonElement {
  return h('button', { class: 'pill-btn quiet icon-only', attrs: { type: 'button', 'aria-label': label, title: label }, on: { click: onClick } }, icon(ic, 'ico sm'));
}

/** Kullanıcının mesajı (dinlerken ara metin için `live`) */
export function userBubble(text: string, live = false): HTMLElement {
  return h('div', { class: `msg user${live ? ' live' : ''}` }, h('div', { class: 'bubble', text }));
}

export function thinkingBubble(): HTMLElement {
  return h('div', { class: 'msg assistant thinking', attrs: { 'aria-label': 'Yanıt hazırlanıyor' } },
    h('div', { class: 'bubble' }, h('span', { class: 'dots' }, h('i'), h('i'), h('i'))));
}

function relayLine(m: ChatMsg): HTMLElement | null {
  if (!m.relay) return null;
  const r = RELAY_TEXT[m.relay.state];
  const busy = m.relay.state === 'sending' || m.relay.state === 'queued';
  return h('div', { class: `relay-state t-${r.tone}${busy ? ' busy' : ''}`, attrs: { role: 'status' } },
    icon(m.relay.state === 'delivered' ? 'check' : 'car', 'ico sm'), h('span', { text: m.relay.error ?? r.text }));
}

export function assistantBubble(m: ChatMsg, a: BubbleActions): HTMLElement {
  if (m.source === 'error') {
    return h('div', { class: 'msg assistant error' },
      h('div', { class: 'bubble' }, h('div', { class: 'err-head' }, icon('warn', 'ico sm'), h('span', { text: 'Yanıt alınamadı' })),
        h('p', { text: m.text })),
      h('div', { class: 'msg-actions' },
        m.action === 'settings' ? pill('Ayarlara git', 'settings', () => a.settings()) : null,
        m.retry ? pill('Tekrar dene', 'refresh', () => a.retry(m.retry ?? '')) : null));
  }
  const src = SOURCE[m.source ?? 'ai'] ?? SOURCE.ai;
  const busy = m.relay?.state === 'sending' || m.relay?.state === 'queued';
  return h('div', { class: `msg assistant s-${m.source ?? 'ai'}` },
    h('div', { class: 'bubble' }, h('p', { text: m.text }),
      h('div', { class: 'msg-meta' }, icon(src.ic, 'ico xs'), h('span', { text: src.label }),
        m.origin === 'sim' ? h('span', { class: 'mini-badge', text: 'SİMÜLASYON' }) : null,
        h('span', { class: 'msg-time', text: hhmm(m.at) }))),
    h('div', { class: 'msg-actions' },
      pill(m.relay?.state === 'delivered' ? 'Tekrar seslendir' : 'Ünitede seslendir', 'speaker', () => a.relay(m.id), 'relay-btn', busy),
      a.canSpeak ? iconPill('Telefonda sesli oku', 'play', () => a.speak(m.text)) : null,
      m.source === 'local' ? pill('Yapay zekâya sor', 'sparkle', () => a.askServer(m.id), 'quiet') : null),
    relayLine(m));
}
