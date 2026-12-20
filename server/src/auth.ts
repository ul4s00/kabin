import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { DeviceInfo, DeviceKind } from '../../src/shared/api.js';

/**
 * Cihaz jetonları. Jetonun kendisi hiçbir yerde saklanmaz; veritabanında
 * yalnızca SHA-256 özeti durur. Doğrulama özet üzerinden yapılır ve bulunan
 * kayıt sabit zamanlı karşılaştırmayla bir kez daha denetlenir.
 */
export const DEVICE_KINDS: readonly DeviceKind[] = ['headunit', 'phone', 'shortcut'];
const TOKEN_PREFIX = 'kbn_';
const TOKEN_BYTES = 32;
/** Son kullanım zamanı her istekte değil, en fazla bu sıklıkla yazılır. */
const LAST_USED_WRITE_MS = 60_000;

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isDeviceKind(v: unknown): v is DeviceKind {
  return typeof v === 'string' && (DEVICE_KINDS as readonly string[]).includes(v);
}

function rowToDevice(row: Record<string, unknown>): Device {
  const kind = row.kind;
  if (!isDeviceKind(kind)) throw new Error('Veritabanında bilinmeyen cihaz türü');
  return {
    id: String(row.id),
    name: String(row.name),
    kind,
    createdAt: Number(row.created_at),
    lastUsedAt: row.last_used_at === null ? null : Number(row.last_used_at),
    revokedAt: row.revoked_at === null ? null : Number(row.revoked_at),
  };
}

export function toDeviceInfo(d: Device): DeviceInfo {
  return { id: d.id, name: d.name, kind: d.kind, createdAt: new Date(d.createdAt).toISOString() };
}

export class DeviceTokens {
  constructor(private readonly db: DatabaseSync, private readonly now: () => number = Date.now) {}

  /** Yeni cihaz ve jeton üretir. Jeton yalnızca burada, bir kez döner. */
  create(name: string, kind: DeviceKind): { device: Device; token: string } {
    const cleanName = name.trim();
    if (cleanName === '' || cleanName.length > 80) throw new Error('Cihaz adı 1–80 karakter olmalı');
    const token = TOKEN_PREFIX + randomBytes(TOKEN_BYTES).toString('base64url');
    const id = randomUUID().slice(0, 8);
    const createdAt = this.now();
    this.db.prepare('INSERT INTO devices (id, name, kind, token_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, cleanName, kind, hashToken(token), createdAt);
    return { device: { id, name: cleanName, kind, createdAt, lastUsedAt: null, revokedAt: null }, token };
  }

  list(): Device[] {
    return this.db.prepare('SELECT * FROM devices ORDER BY created_at').all().map(rowToDevice);
  }

  /** Jetonu iptal eder. Kayıt silinmez (geçmiş görünür kalsın). */
  revoke(id: string): boolean {
    const r = this.db.prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(this.now(), id);
    return Number(r.changes) > 0;
  }

  /** `Authorization` başlığından cihazı bulur; geçersiz/iptal edilmişse null. */
  verify(authorization: string | undefined): Device | null {
    if (!authorization) return null;
    const m = /^Bearer\s+(\S+)\s*$/i.exec(authorization);
    if (!m || !m[1].startsWith(TOKEN_PREFIX) || m[1].length > 200) return null;
    const presented = hashToken(m[1]);
    const row = this.db.prepare('SELECT * FROM devices WHERE token_hash = ?').get(presented);
    if (!row) return null;
    const stored = Buffer.from(String(row.token_hash), 'hex');
    const given = Buffer.from(presented, 'hex');
    if (stored.length !== given.length || !timingSafeEqual(stored, given)) return null;
    const device = rowToDevice(row);
    if (device.revokedAt !== null) return null;
    const t = this.now();
    if (device.lastUsedAt === null || t - device.lastUsedAt >= LAST_USED_WRITE_MS) {
      this.db.prepare('UPDATE devices SET last_used_at = ? WHERE id = ?').run(t, device.id);
      device.lastUsedAt = t;
    }
    return device;
  }
}
