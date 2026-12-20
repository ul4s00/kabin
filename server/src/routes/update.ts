import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { WebUpdate } from '../../../src/shared/api.js';
import { sendFile } from '../files.js';
import { notFound, sendJson, sendNoContent } from '../http.js';
import type { Route } from '../router.js';

/**
 * Arayüz güncellemesi. KABIN_RELEASES_DIR içindeki `kabin-web-X.Y.Z.zip`
 * dosyalarından en yüksek sürüm yayınlanmış sayılır.
 */
const RELEASE_RE = /^kabin-web-(\d{1,4})\.(\d{1,4})\.(\d{1,4})\.zip$/;
const FILES_PREFIX = '/v1/update/web/files/';

interface Release { name: string; version: string; parts: number[]; path: string }

const shaCache = new Map<string, string>();

function sha256Of(path: string, size: number, mtimeMs: number): string {
  const key = `${path}:${size}:${mtimeMs}`;
  let sum = shaCache.get(key);
  if (!sum) {
    sum = createHash('sha256').update(readFileSync(path)).digest('hex');
    shaCache.set(key, sum);
  }
  return sum;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export function latestRelease(dir: string): Release | null {
  if (!existsSync(dir)) return null;
  let best: Release | null = null;
  for (const name of readdirSync(dir)) {
    const m = RELEASE_RE.exec(name);
    if (!m) continue;
    const parts = [Number(m[1]), Number(m[2]), Number(m[3])];
    const path = join(dir, name);
    if (!statSync(path).isFile()) continue;
    if (!best || compare(parts, best.parts) > 0) best = { name, version: parts.join('.'), parts, path };
  }
  return best;
}

export const updateRoutes: Route[] = [
  {
    method: 'GET', path: '/v1/update/web', access: ['headunit'],
    handle({ res, deps }) {
      const rel = latestRelease(deps.config.releasesDir);
      if (!rel) {
        sendNoContent(res);
        return;
      }
      const st = statSync(rel.path);
      const body: WebUpdate = {
        version: rel.version,
        url: FILES_PREFIX + rel.name,
        sha256: sha256Of(rel.path, st.size, st.mtimeMs),
        sizeBytes: st.size,
        publishedAt: st.mtime.toISOString(),
      };
      sendJson(res, 200, body);
    },
  },
  {
    method: 'GET', path: `${FILES_PREFIX}*`, access: ['headunit'], head: true,
    handle({ req, res, rest, deps }) {
      // Yalnızca sürüm adı kalıbına uyan düz dosya adları: yol kaçışı mümkün değil.
      if (!RELEASE_RE.test(rest)) throw notFound();
      const path = join(deps.config.releasesDir, rest);
      if (!existsSync(path)) throw notFound();
      const st = statSync(path);
      if (!st.isFile()) throw notFound();
      sendFile(res, path, st, req.method === 'HEAD', 'private, max-age=3600');
    },
  },
];
