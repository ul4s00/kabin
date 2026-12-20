import { readJson, sendJson } from '../http.js';
import type { Route } from '../router.js';
import { parseAssistant } from '../schemas.js';

/** POST /v1/assistant — AI ağ geçidi. Anahtar yalnızca sunucuda. */
export const assistantRoutes: Route[] = [
  {
    method: 'POST', path: '/v1/assistant', access: ['headunit', 'phone'],
    async handle({ req, res, device, deps }) {
      if (!device) return;
      const request = parseAssistant(await readJson(req, deps.config.bodyLimitBytes));
      sendJson(res, 200, await deps.assistant.answer(device.id, request));
    },
  },
];
