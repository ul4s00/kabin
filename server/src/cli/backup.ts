import { mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadConfig } from '../config.js';
import { openDatabase } from '../db.js';

/**
 * Veritabanının tutarlı bir kopyasını alır (SQLite `VACUUM INTO`; sunucu
 * çalışırken de güvenli). Son KEEP kopya tutulur.
 *   npm run server:backup            → <veri>/backups/
 *   npm run server:backup -- /yol    → verilen klasör
 */
const KEEP = 14;

function main(): void {
  const config = loadConfig();
  const dir = resolve(process.argv[2] ?? join(config.dataDir, 'backups'));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const target = join(dir, `kabin-${stamp}.db`);
  const db = openDatabase(config.dbPath);
  try {
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  } finally {
    db.close();
  }
  const old = readdirSync(dir).filter((n) => /^kabin-.*\.db$/.test(n)).sort().slice(0, -KEEP);
  for (const n of old) unlinkSync(join(dir, n));
  process.stdout.write(`Yedek alındı: ${target}${old.length ? ` (${old.length} eski yedek silindi)` : ''}\n`);
}

main();
