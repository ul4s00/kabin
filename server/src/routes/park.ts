import type { ParkLocation } from '../../../src/shared/api.js';
import { notFound, queryInt, readJson, sendJson, sendNoContent } from '../http.js';
import type { Route } from '../router.js';
import { parsePark } from '../schemas.js';

const HISTORY_DEFAULT = 20;
const HISTORY_MAX = 100;

/** Park konumu gerçek dünya bilgisidir; origin taşımaz. */
export const parkRoutes: Route[] = [
  {
    method: 'POST', path: '/v1/park', access: ['headunit', 'phone', 'shortcut'],
    async handle({ req, res, device, deps }) {
      if (!device) return;
      const loc = parsePark(await readJson(req, deps.config.bodyLimitBytes), deps.now(), device.kind);
      deps.db.prepare('INSERT INTO park (at, body, device_id, received_at) VALUES (?, ?, ?, ?)')
        .run(loc.at, JSON.stringify(loc), device.id, deps.now());
      sendNoContent(res);
    },
  },
  {
    method: 'GET', path: '/v1/park', access: 'any',
    handle({ res, deps }) {
      const row = deps.db.prepare('SELECT body FROM park ORDER BY at DESC, id DESC LIMIT 1').get();
      if (!row) throw notFound('Kayıtlı park konumu yok');
      sendJson(res, 200, JSON.parse(String(row.body)) as ParkLocation);
    },
  },
  {
    method: 'GET', path: '/v1/park/history', access: 'any',
    handle({ res, url, deps }) {
      const limit = queryInt(url.searchParams, 'limit', HISTORY_DEFAULT, 1, HISTORY_MAX);
      const rows = deps.db.prepare('SELECT body FROM park ORDER BY at DESC, id DESC LIMIT ?').all(limit);
      sendJson(res, 200, { items: rows.map((r) => JSON.parse(String(r.body)) as ParkLocation) });
    },
  },
];
