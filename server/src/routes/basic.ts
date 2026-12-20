import { API_VERSION, type HealthResponse } from '../../../src/shared/api.js';
import { toDeviceInfo } from '../auth.js';
import { sendJson } from '../http.js';
import type { Route } from '../router.js';

/** GET /v1/health (kimliksiz) · GET /v1/me */
export const basicRoutes: Route[] = [
  {
    method: 'GET', path: '/v1/health', access: 'none',
    handle({ res, deps }) {
      const body: HealthResponse = {
        ok: true, apiVersion: API_VERSION, serverVersion: deps.config.serverVersion,
        time: new Date(deps.now()).toISOString(),
      };
      sendJson(res, 200, body);
    },
  },
  {
    method: 'GET', path: '/v1/me', access: 'any',
    handle({ res, device }) {
      if (device) sendJson(res, 200, toDeviceInfo(device));
    },
  },
];
