import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * SQLite veritabanı (node:sqlite, ek paket yok). Şema sürümü `PRAGMA user_version`
 * ile tutulur; her geçiş (migration) yalnızca bir kez ve sırayla uygulanır.
 *
 * Gerçek/simülasyon ayrımı: araç verisi taşıyan her tabloda `origin` sütunu
 * CHECK kısıtıyla yalnızca 'real' | 'sim' olabilir ve anahtarın parçasıdır;
 * sorgular her zaman `WHERE origin = ?` ile yapılır.
 */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE devices (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    kind         TEXT NOT NULL CHECK (kind IN ('headunit', 'phone', 'shortcut')),
    token_hash   TEXT NOT NULL UNIQUE,
    created_at   INTEGER NOT NULL,
    last_used_at INTEGER,
    revoked_at   INTEGER
  );
  CREATE TABLE snapshots (
    origin      TEXT PRIMARY KEY CHECK (origin IN ('real', 'sim')),
    at          INTEGER NOT NULL,
    body        TEXT NOT NULL,
    received_at INTEGER NOT NULL
  );
  CREATE TABLE trips (
    id          TEXT PRIMARY KEY,
    origin      TEXT NOT NULL CHECK (origin IN ('real', 'sim')),
    started_at  INTEGER NOT NULL,
    body        TEXT NOT NULL,
    received_at INTEGER NOT NULL
  );
  CREATE INDEX trips_origin_started ON trips (origin, started_at DESC);
  CREATE TABLE maintenance (
    origin     TEXT PRIMARY KEY CHECK (origin IN ('real', 'sim')),
    body       TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE park (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    at          INTEGER NOT NULL,
    body        TEXT NOT NULL,
    device_id   TEXT NOT NULL,
    received_at INTEGER NOT NULL
  );
  CREATE INDEX park_at ON park (at DESC);
  `,
  // 2: sohbet belleği (cihaz başına) ve kafa ünitesinde seslendirme kuyruğu
  `
  CREATE TABLE chat_turns (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id  TEXT NOT NULL,
    origin     TEXT CHECK (origin IS NULL OR origin IN ('real', 'sim')),
    at         INTEGER NOT NULL,
    question   TEXT NOT NULL,
    answer     TEXT NOT NULL
  );
  CREATE INDEX chat_turns_device ON chat_turns (device_id, id DESC);
  CREATE TABLE relay (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    text         TEXT NOT NULL,
    question     TEXT,
    from_device  TEXT NOT NULL,
    from_name    TEXT NOT NULL,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL,
    delivered_at INTEGER
  );
  CREATE INDEX relay_expires ON relay (expires_at);
  `,
];

export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA user_version').get();
  const current = Number(row?.user_version ?? 0);
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}
