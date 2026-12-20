import type { DatabaseSync } from 'node:sqlite';
import type { RelayAccepted, RelayMessage, RelayRequest, RelayStatus } from '../../../src/shared/api.js';
import type { Device } from '../auth.js';

/** Süresi dolmuş iletiler bu kadar sonra silinir (durum sorgusu için kısa süre tutulur). */
const PURGE_AFTER_MS = 24 * 3_600_000;
/** Tek yoklamada dönen en fazla ileti */
const MAX_BATCH = 10;

/**
 * Kafa ünitesinde seslendirme kuyruğu. iPhone yanıtı kuyruğa koyar; ünite
 * kısa yoklamayla `after` imlecinden sonraki, süresi dolmamış iletileri alır.
 * Alınan ileti "teslim edildi" işaretlenir (telefon durumu görebilir).
 * İmleç istemcide durur; aynı ileti iki kez okunmaz, kaybolan yanıt yeniden
 * istenebilir (imleç ilerlemediyse aynı iletiler tekrar döner).
 */
export class RelayQueue {
  constructor(private readonly db: DatabaseSync, private readonly ttlMs: number, private readonly now: () => number) {}

  push(from: Device, req: RelayRequest): RelayAccepted {
    const t = this.now();
    this.db.prepare('DELETE FROM relay WHERE expires_at < ?').run(t - PURGE_AFTER_MS);
    const expiresAt = t + this.ttlMs;
    const r = this.db.prepare(`
      INSERT INTO relay (text, question, from_device, from_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(req.text, req.question ?? null, from.id, from.name, t, expiresAt);
    return { id: Number(r.lastInsertRowid), expiresAt };
  }

  /** `after`'dan sonraki canlı iletiler ve yeni imleç. */
  pull(after: number): { items: RelayMessage[]; cursor: number } {
    const t = this.now();
    const maxRow = this.db.prepare('SELECT MAX(id) AS id FROM relay').get();
    const maxId = Number(maxRow?.id ?? 0);
    // Veritabanı sıfırlandıysa (imleç en büyük kimlikten ileride) baştan oku.
    const from = after > maxId ? 0 : after;
    const rows = this.db.prepare(`
      SELECT id, text, question, from_name, created_at, expires_at FROM relay
      WHERE id > ? AND expires_at > ? ORDER BY id ASC LIMIT ?`).all(from, t, MAX_BATCH);
    const items = rows.map((r): RelayMessage => ({
      id: Number(r.id),
      text: String(r.text),
      question: r.question === null ? null : String(r.question),
      from: String(r.from_name),
      createdAt: Number(r.created_at),
      expiresAt: Number(r.expires_at),
    }));
    if (items.length > 0) {
      this.db.prepare('UPDATE relay SET delivered_at = ? WHERE id >= ? AND id <= ? AND delivered_at IS NULL')
        .run(t, items[0].id, items[items.length - 1].id);
    }
    // Dolmuş iletiler de atlanır: imleç en az okunan son iletiye, en fazla en büyük kimliğe gider.
    const cursor = items.length === MAX_BATCH ? items[items.length - 1].id : Math.max(from, maxId);
    return { items, cursor };
  }

  /** Yalnızca iletiyi gönderen cihaz durumunu görebilir. */
  status(id: number, deviceId: string): RelayStatus | null {
    const r = this.db.prepare('SELECT id, delivered_at, expires_at FROM relay WHERE id = ? AND from_device = ?').get(id, deviceId);
    if (!r) return null;
    return { id: Number(r.id), deliveredAt: r.delivered_at === null ? null : Number(r.delivered_at), expiresAt: Number(r.expires_at) };
  }
}
