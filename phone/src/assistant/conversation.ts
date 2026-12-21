/**
 * Telefon asistanının sohbeti: önce telefonda (araç verisi soruları), sonra
 * sunucudaki yapay zekâ. İstenirse yanıt kafa ünitesinde seslendirilir
 * (POST /v1/assistant/relay) ve ünitenin aldığı izlenir. Sohbet telefonda saklanır.
 */
import type { DataOrigin } from '../../../src/core/types';
import type { AssistantRequest, RelayStatus } from '../../../src/shared/api';
import { ApiFailure } from '../api';
import type { Backend } from '../backend';
import type { AppState } from '../state';
import { KEY_PREFIX, readJson, writeJson, type StringStore } from '../storage';
import { localAnswer } from './local';

export type MsgSource = 'ai' | 'local' | 'demo' | 'error';
export type RelayState = 'sending' | 'queued' | 'delivered' | 'expired' | 'failed';

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: number;
  source?: MsgSource;
  /** Yanıta giren araç kaydının kaynağı (etiket için) */
  origin?: DataOrigin | null;
  /** Hata yanıtında: tekrar sorulacak soru ve eylem */
  retry?: string;
  action?: 'settings';
  relay?: { state: RelayState; id?: number; error?: string };
}

export interface ConversationDeps {
  backend: () => Backend;
  state: () => AppState;
  store: StringStore;
  now?: () => number;
  /** Ünite durumu yoklama aralığı (ms) */
  pollMs?: number;
}

const KEY = `${KEY_PREFIX}assistant`;
const KEEP = 40;
const POLL_MS = 2000;

interface Saved { messages: ChatMsg[]; autoRelay: boolean; fresh: boolean }

/** Hata → kullanıcıya gösterilen Türkçe metin. */
export function failureText(e: unknown): { text: string; action?: 'settings' } {
  if (!(e instanceof ApiFailure)) return { text: 'Beklenmeyen bir hata oluştu.' };
  if (e.kind === 'unpaired') return { text: 'Sunucuyla eşleştirilmedi. Yapay zekâya sormak için Ayarlar’dan eşleştir.', action: 'settings' };
  if (e.kind === 'unauthorized') return { text: 'Cihaz jetonu geçersiz ya da iptal edilmiş.', action: 'settings' };
  if (e.kind === 'offline') return { text: 'Sunucuya ulaşılamadı. İnternet ya da Tailscale bağlantını kontrol et.' };
  if (e.kind === 'timeout') return { text: 'Sunucu zamanında yanıt vermedi. Biraz sonra tekrar dene.' };
  if (e.code === 'ai_not_configured') {
    return { text: 'Sunucuda yapay zekâ henüz yapılandırılmamış. Araç verisi soruları (ör. “Motor sıcaklığı”, “P0299 ne demek”) yine de yanıtlanır.' };
  }
  return { text: e.message || 'Sunucu hatası.' };
}

export class Conversation {
  messages: ChatMsg[];
  autoRelay: boolean;
  busy = false;
  private fresh: boolean;
  private seq = 0;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;

  constructor(private readonly d: ConversationDeps) {
    const saved = readJson<Partial<Saved>>(d.store, KEY, {});
    this.messages = Array.isArray(saved.messages) ? saved.messages.filter((m) => m && typeof m.text === 'string') : [];
    // Yeniden açılışta yarım kalan seslendirme izlenmez
    for (const m of this.messages) if (m.relay && (m.relay.state === 'sending' || m.relay.state === 'queued')) m.relay = { ...m.relay, state: 'expired' };
    this.autoRelay = saved.autoRelay === true;
    this.fresh = saved.fresh !== false;
    this.now = d.now ?? (() => Date.now());
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private changed(): void {
    writeJson(this.d.store, KEY, { messages: this.messages.slice(-KEEP), autoRelay: this.autoRelay, fresh: this.fresh } satisfies Saved);
    for (const fn of this.listeners) fn();
  }

  private push(m: Omit<ChatMsg, 'id' | 'at'>): ChatMsg {
    const msg: ChatMsg = { ...m, id: `${this.now()}-${++this.seq}`, at: this.now() };
    this.messages = [...this.messages, msg].slice(-KEEP);
    return msg;
  }

  setAutoRelay(on: boolean): void { this.autoRelay = on; this.changed(); }

  /** Yeni konu: telefondaki sohbet silinir, sunucudaki bellek bir sonraki soruda sıfırlanır. */
  reset(): void { this.messages = []; this.fresh = true; this.changed(); }

  /** `forceServer`: telefonda yanıtlanabilecek soruyu da yapay zekâya sor. */
  async ask(raw: string, forceServer = false): Promise<void> {
    const text = raw.trim();
    if (!text || this.busy) return;
    this.push({ role: 'user', text });
    this.busy = true;
    this.changed();
    const state = this.d.state();
    let reply: ChatMsg;
    const local = forceServer ? null : await localAnswer(text, state, this.now());
    if (local) {
      reply = this.push({ role: 'assistant', text: local.text, source: 'local', origin: state.origin });
    } else {
      const backend = this.d.backend();
      const req: AssistantRequest = { utterance: text, driving: false, vehicle: null, memory: {}, origin: state.origin };
      if (this.fresh) req.newConversation = true;
      try {
        const res = await backend.ask(req);
        this.fresh = false;
        reply = this.push({ role: 'assistant', text: res.text, source: backend.demo ? 'demo' : 'ai', origin: res.context?.origin ?? null });
      } catch (e) {
        const f = failureText(e);
        reply = this.push({ role: 'assistant', text: f.text, source: 'error', retry: text, action: f.action });
      }
    }
    this.busy = false;
    this.changed();
    if (this.autoRelay && reply.source !== 'error') void this.relay(reply.id);
  }

  private update(id: string, patch: Partial<ChatMsg>): ChatMsg | null {
    let found: ChatMsg | null = null;
    this.messages = this.messages.map((m) => (m.id === id ? (found = { ...m, ...patch }) : m));
    this.changed();
    return found;
  }

  /** Yanıtı kafa ünitesinde seslendir; ünite alana ya da süre dolana kadar izle. */
  async relay(id: string): Promise<void> {
    const idx = this.messages.findIndex((m) => m.id === id);
    const msg = this.messages[idx];
    if (!msg || msg.role !== 'assistant' || msg.relay?.state === 'sending' || msg.relay?.state === 'queued') return;
    const question = this.messages.slice(0, idx).reverse().find((m) => m.role === 'user')?.text;
    this.update(id, { relay: { state: 'sending' } });
    const backend = this.d.backend();
    let accepted;
    try {
      accepted = await backend.relay(question ? { text: msg.text.slice(0, 600), question: question.slice(0, 300) } : { text: msg.text.slice(0, 600) });
    } catch (e) {
      this.update(id, { relay: { state: 'failed', error: failureText(e).text } });
      return;
    }
    this.update(id, { relay: { state: 'queued', id: accepted.id } });
    const pollMs = this.d.pollMs ?? POLL_MS;
    while (this.now() < accepted.expiresAt) {
      await new Promise((r) => setTimeout(r, pollMs));
      let st: RelayStatus | null = null;
      try { st = await backend.relayStatus(accepted.id); } catch { /* geçici hata: yoklamaya devam */ }
      if (st?.deliveredAt != null) { this.update(id, { relay: { state: 'delivered', id: accepted.id } }); return; }
      if (!this.messages.some((m) => m.id === id)) return; // sohbet silindi
    }
    this.update(id, { relay: { state: 'expired', id: accepted.id } });
  }
}
