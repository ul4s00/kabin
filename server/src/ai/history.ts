import type { DatabaseSync } from 'node:sqlite';
import type { DataOrigin } from '../../../src/core/types.js';
import type { ChatMessage } from './provider.js';

/** Cihaz başına en fazla bu kadar tur saklanır; eskiler silinir. */
const KEEP_ROWS = 50;

export interface ChatTurn { question: string; answer: string; at: number }

/**
 * Sohbet belleği (SQLite, cihaz başına). Yalnızca son N tur ve son
 * `ttlMin` dakika bağlama girer; farklı veri kaynağıyla (real/sim)
 * konuşulmuş turlar karıştırılmaz.
 */
export class ChatHistory {
  constructor(
    private readonly db: DatabaseSync,
    private readonly turns: number,
    private readonly ttlMin: number,
    private readonly now: () => number,
  ) {}

  get enabled(): boolean { return this.turns > 0; }

  /** Eskiden yeniye sıralı son turlar. */
  recent(deviceId: string, origin: DataOrigin | null): ChatTurn[] {
    if (!this.enabled) return [];
    const since = this.now() - this.ttlMin * 60_000;
    const rows = this.db.prepare(`
      SELECT question, answer, at FROM chat_turns
      WHERE device_id = ? AND at >= ? AND origin IS ?
      ORDER BY id DESC LIMIT ?`).all(deviceId, since, origin, this.turns);
    return rows.reverse().map((r) => ({ question: String(r.question), answer: String(r.answer), at: Number(r.at) }));
  }

  /** Önceki turları model mesajlarına çevirir (user/assistant sırasıyla). */
  messages(deviceId: string, origin: DataOrigin | null): ChatMessage[] {
    return this.recent(deviceId, origin).flatMap((t): ChatMessage[] => [
      { role: 'user', content: t.question },
      { role: 'assistant', content: t.answer },
    ]);
  }

  add(deviceId: string, origin: DataOrigin | null, question: string, answer: string): void {
    if (!this.enabled) return;
    this.db.prepare('INSERT INTO chat_turns (device_id, origin, at, question, answer) VALUES (?, ?, ?, ?, ?)')
      .run(deviceId, origin, this.now(), question, answer);
    this.db.prepare(`
      DELETE FROM chat_turns WHERE device_id = ? AND id NOT IN
        (SELECT id FROM chat_turns WHERE device_id = ? ORDER BY id DESC LIMIT ?)`).run(deviceId, deviceId, KEEP_ROWS);
  }

  clear(deviceId: string): void {
    this.db.prepare('DELETE FROM chat_turns WHERE device_id = ?').run(deviceId);
  }
}
