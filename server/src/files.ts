import { createReadStream, realpathSync, statSync, type Stats } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { HttpError, notFound } from './http.js';

/** Statik dosya yardımcıları: güvenli yol çözme, MIME türü, akışla gönderme. */
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
};

export function mimeFor(path: string): string {
  return MIME[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

function inside(root: string, target: string): boolean {
  return target === root || target.startsWith(root.endsWith(sep) ? root : root + sep);
}

/**
 * URL yolunu kök klasör içindeki gerçek dosya yoluna çevirir. Kökten çıkan
 * (`..`, kodlanmış `%2e%2e`, `%2f`, ters bölü, NUL, sembolik bağ) her deneme
 * ve gizli dosyalar (`.env` gibi) reddedilir. Dosya yoksa null.
 */
export function resolveInside(root: string, urlPath: string): { path: string; stat: Stats } | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    throw new HttpError(400, 'invalid', 'Geçersiz yol kodlaması');
  }
  if (decoded.includes('\0') || decoded.includes('\\')) throw notFound();
  const segments = decoded.split('/').filter((s) => s !== '');
  if (segments.some((s) => s === '..' || s.startsWith('.'))) throw notFound();
  const target = resolve(root, ...segments);
  if (!inside(root, target)) throw notFound();
  let real: string;
  let realRoot: string;
  try {
    real = realpathSync(target);
    realRoot = realpathSync(root);
  } catch {
    return null;
  }
  if (!inside(realRoot, real)) throw notFound();
  return { path: real, stat: statSync(real) };
}

/** Dosyayı akışla gönderir (HEAD isteğinde yalnızca başlıklar). */
export function sendFile(res: ServerResponse, path: string, stat: Stats, head: boolean, cacheControl: string): void {
  res.statusCode = 200;
  res.setHeader('content-type', mimeFor(path));
  res.setHeader('content-length', stat.size);
  res.setHeader('last-modified', stat.mtime.toUTCString());
  res.setHeader('cache-control', cacheControl);
  if (head) {
    res.end();
    return;
  }
  const stream = createReadStream(path);
  stream.on('error', () => res.end());
  stream.pipe(res);
}
