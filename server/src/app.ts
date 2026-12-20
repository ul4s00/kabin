import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Device } from './auth.js';
import { applyCors } from './cors.js';
import { HttpError, sendError, sendNoContent, setBaseHeaders } from './http.js';
import { errorSummary } from './log.js';
import { findRoute, type AppDeps, type Route } from './router.js';
import { assistantRoutes } from './routes/assistant.js';
import { basicRoutes } from './routes/basic.js';
import { parkRoutes } from './routes/park.js';
import { staticRoutes } from './routes/static.js';
import { tripRoutes } from './routes/trips.js';
import { updateRoutes } from './routes/update.js';
import { vehicleRoutes } from './routes/vehicle.js';

export const ROUTES: readonly Route[] = [
  ...basicRoutes, ...vehicleRoutes, ...tripRoutes, ...parkRoutes,
  ...assistantRoutes, ...updateRoutes, ...staticRoutes,
];

/** HTTP sunucusunu kurar (dinlemeye başlatmaz). */
export function createApp(deps: AppDeps): Server {
  const server = createServer((req, res) => {
    void handle(req, res, deps);
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  return server;
}

async function handle(req: IncomingMessage, res: ServerResponse, deps: AppDeps): Promise<void> {
  const started = deps.now();
  let deviceId = '-';
  let pathname = '?';
  setBaseHeaders(res);
  try {
    const url = new URL(req.url ?? '/', 'http://kabin.local');
    pathname = url.pathname;
    const method = req.method ?? 'GET';

    if (applyCors(req, res, deps.config.corsOrigins) === 'denied') {
      throw new HttpError(403, 'cors_denied', 'Bu kökenden gelen isteklere izin verilmiyor');
    }
    if (method === 'OPTIONS') {
      sendNoContent(res);
      return;
    }
    const match = findRoute(ROUTES, method, pathname);
    if (match === null) throw new HttpError(404, 'not_found', 'Böyle bir uç yok');
    if (match === 'method_not_allowed') throw new HttpError(405, 'method_not_allowed', 'Bu yöntem desteklenmiyor');

    const { route, rest } = match;
    let device: Device | null = null;
    if (route.access !== 'none') {
      const auth = req.headers.authorization;
      device = deps.tokens.verify(typeof auth === 'string' ? auth : undefined);
      if (!device) {
        throw new HttpError(401, 'unauthorized', 'Geçerli bir cihaz jetonu gerekli', { 'www-authenticate': 'Bearer' });
      }
      deviceId = device.id;
      if (route.access !== 'any' && !route.access.includes(device.kind)) {
        throw new HttpError(403, 'forbidden', 'Bu cihaz türü bu ucu kullanamaz');
      }
    }
    await route.handle({ req, res, url, device, rest, deps });
  } catch (err) {
    if (res.headersSent) {
      res.end();
    } else if (err instanceof HttpError) {
      sendError(res, err);
    } else {
      deps.log.error(`hata ${req.method ?? '?'} ${pathname}: ${errorSummary(err)}`);
      sendError(res, new HttpError(500, 'internal', 'Sunucu hatası'));
    }
  } finally {
    // Gövde, sorgu dizesi ve başlıklar günlüğe yazılmaz.
    deps.log.info(`${req.method ?? '?'} ${pathname} ${res.statusCode} ${deps.now() - started}ms cihaz=${deviceId}`);
  }
}
