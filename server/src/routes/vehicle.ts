import type { MaintenanceState, VehicleSnapshot } from '../../../src/shared/api.js';
import { notFound, readJson, sendJson, sendNoContent } from '../http.js';
import type { Route } from '../router.js';
import { parseMaintenance, parseSnapshot } from '../schemas.js';
import { queryOrigin } from '../validate.js';

/** Anlık araç durumu ve bakım defteri. Her kaynak (real/sim) kendi satırında. */
export const vehicleRoutes: Route[] = [
  {
    method: 'POST', path: '/v1/snapshot', access: ['headunit'],
    async handle({ req, res, deps }) {
      const snap = parseSnapshot(await readJson(req, deps.config.bodyLimitBytes));
      // Daha eski bir örnek (geç gelen istek) yenisinin üzerine yazmaz.
      deps.db.prepare(`
        INSERT INTO snapshots (origin, at, body, received_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (origin) DO UPDATE SET at = excluded.at, body = excluded.body, received_at = excluded.received_at
        WHERE excluded.at >= snapshots.at`).run(snap.origin, snap.at, JSON.stringify(snap), deps.now());
      sendNoContent(res);
    },
  },
  {
    method: 'GET', path: '/v1/snapshot', access: 'any',
    handle({ res, url, deps }) {
      const origin = queryOrigin(url.searchParams);
      const row = deps.db.prepare('SELECT body FROM snapshots WHERE origin = ?').get(origin);
      if (!row) throw notFound(`${origin} kaynağından anlık durum yok`);
      sendJson(res, 200, JSON.parse(String(row.body)) as VehicleSnapshot);
    },
  },
  {
    method: 'PUT', path: '/v1/maintenance', access: ['headunit'],
    async handle({ req, res, deps }) {
      const state = parseMaintenance(await readJson(req, deps.config.bodyLimitBytes), deps.now());
      deps.db.prepare(`
        INSERT INTO maintenance (origin, body, updated_at) VALUES (?, ?, ?)
        ON CONFLICT (origin) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`)
        .run(state.origin, JSON.stringify(state), state.updatedAt);
      sendNoContent(res);
    },
  },
  {
    method: 'GET', path: '/v1/maintenance', access: 'any',
    handle({ res, url, deps }) {
      const origin = queryOrigin(url.searchParams);
      const row = deps.db.prepare('SELECT body FROM maintenance WHERE origin = ?').get(origin);
      if (!row) throw notFound(`${origin} kaynağından bakım kaydı yok`);
      sendJson(res, 200, JSON.parse(String(row.body)) as MaintenanceState);
    },
  },
];
