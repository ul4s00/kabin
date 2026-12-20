import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * CORS izin listesi. Kökeni olmayan istekler (curl, Android yerel kodu,
 * Kestirmeler) ve sunucunun kendi kökeninden gelenler (iPhone PWA, /app)
 * her zaman kabul edilir; başka bir kökenden gelen tarayıcı isteği reddedilir.
 */
export type CorsVerdict = 'none' | 'allowed' | 'denied';

const ALLOW_METHODS = 'GET, POST, PUT, OPTIONS';
const ALLOW_HEADERS = 'authorization, content-type';
const MAX_AGE_S = '600';

function sameOrigin(origin: string, host: string | undefined): boolean {
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function applyCors(req: IncomingMessage, res: ServerResponse, allowList: readonly string[]): CorsVerdict {
  const raw = req.headers.origin;
  const origin = typeof raw === 'string' ? raw : undefined;
  res.setHeader('vary', 'Origin');
  if (origin === undefined) return 'none';
  const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
  if (!allowList.includes(origin) && !sameOrigin(origin, host)) return 'denied';
  res.setHeader('access-control-allow-origin', origin);
  res.setHeader('access-control-allow-methods', ALLOW_METHODS);
  res.setHeader('access-control-allow-headers', ALLOW_HEADERS);
  res.setHeader('access-control-max-age', MAX_AGE_S);
  return 'allowed';
}
