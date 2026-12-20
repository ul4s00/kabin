import type { TripRecord } from '../../../src/core/trip/TripComputer.js';
import type { TripListResponse, TripSyncResponse } from '../../../src/shared/api.js';
import { queryInt, readJson, sendJson } from '../http.js';
import type { Route } from '../router.js';
import { parseTripSync } from '../schemas.js';
import { queryOrigin } from '../validate.js';

const LIST_DEFAULT = 50;
const LIST_MAX = 200;
const BEFORE_MAX = 4_102_444_800_000;

/** Yolculuk eşitleme (id ile tekil) ve listeleme (yalnızca istenen kaynak). */
export const tripRoutes: Route[] = [
  {
    method: 'POST', path: '/v1/sync/trips', access: ['headunit'],
    async handle({ req, res, deps }) {
      const trips = parseTripSync(await readJson(req, deps.config.bodyLimitBytes));
      const insert = deps.db.prepare(`
        INSERT INTO trips (id, origin, started_at, body, received_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (id) DO NOTHING`);
      const now = deps.now();
      let accepted = 0;
      deps.db.exec('BEGIN');
      try {
        for (const t of trips) {
          accepted += Number(insert.run(t.id, t.origin, t.startedAt, JSON.stringify(t), now).changes);
        }
        deps.db.exec('COMMIT');
      } catch (err) {
        deps.db.exec('ROLLBACK');
        throw err;
      }
      const body: TripSyncResponse = { accepted, duplicates: trips.length - accepted };
      sendJson(res, 200, body);
    },
  },
  {
    method: 'GET', path: '/v1/trips', access: 'any',
    handle({ res, url, deps }) {
      const q = url.searchParams;
      const origin = queryOrigin(q);
      const limit = queryInt(q, 'limit', LIST_DEFAULT, 1, LIST_MAX);
      const before = queryInt(q, 'before', BEFORE_MAX, 0, BEFORE_MAX);
      const rows = deps.db.prepare(`
        SELECT body FROM trips WHERE origin = ? AND started_at < ?
        ORDER BY started_at DESC LIMIT ?`).all(origin, before, limit);
      const body: TripListResponse = { trips: rows.map((r) => JSON.parse(String(r.body)) as TripRecord) };
      sendJson(res, 200, body);
    },
  },
];
