import { extname, join } from 'node:path';
import { notFound } from '../http.js';
import { resolveInside, sendFile } from '../files.js';
import type { Route } from '../router.js';

const NO_CACHE = 'no-cache';
const HOUR = 'public, max-age=3600';
// Vite'in `assets/` altındaki dosya adları içerik özeti taşır; değişmezler.
const IMMUTABLE = 'public, max-age=31536000, immutable';

/**
 * GET /app/… — iPhone PWA statik dosyaları (KABIN_PHONE_DIR).
 * Uzantısız ve bulunamayan yollar index.html'e düşer (tek sayfa uygulama).
 */
export const staticRoutes: Route[] = [
  {
    method: 'GET', path: '/app*', access: 'none', head: true,
    handle({ req, res, rest, deps }) {
      if (rest === '') {
        res.statusCode = 301;
        res.setHeader('location', '/app/');
        res.end();
        return;
      }
      if (!rest.startsWith('/')) throw notFound();
      const root = deps.config.phoneDir;
      const head = req.method === 'HEAD';
      let found = resolveInside(root, rest);
      if (found && found.stat.isDirectory()) found = resolveInside(root, join(rest, 'index.html'));
      if (!found && extname(rest) === '') found = resolveInside(root, '/index.html');
      if (!found || !found.stat.isFile()) throw notFound('Dosya bulunamadı');
      res.setHeader('x-frame-options', 'DENY');
      const cache = found.path.endsWith('.html') || found.path.endsWith('sw.js') ? NO_CACHE
        : rest.startsWith('/assets/') ? IMMUTABLE : HOUR;
      sendFile(res, found.path, found.stat, head, cache);
    },
  },
];
