import { HttpError, invalid, notFound, queryInt, readJson, sendJson } from '../http.js';
import type { Route } from '../router.js';
import { parseAssistant, parseRelay } from '../schemas.js';

const RELAY_PREFIX = '/v1/assistant/relay/';

/**
 * POST /v1/assistant — AI ağ geçidi (anahtar yalnızca sunucuda).
 * /v1/assistant/relay — iPhone'un yanıtı kafa ünitesinde seslendirmesi için kuyruk.
 */
export const assistantRoutes: Route[] = [
  {
    method: 'POST', path: '/v1/assistant', access: ['headunit', 'phone'],
    async handle({ req, res, device, deps }) {
      if (!device) return;
      const request = parseAssistant(await readJson(req, deps.config.bodyLimitBytes));
      sendJson(res, 200, await deps.assistant.answer(device, request));
    },
  },
  {
    method: 'POST', path: '/v1/assistant/relay', access: ['phone'],
    async handle({ req, res, device, deps }) {
      if (!device) return;
      const body = parseRelay(await readJson(req, deps.config.bodyLimitBytes));
      const wait = deps.relayLimiter.take(device.id);
      if (wait > 0) {
        throw new HttpError(429, 'rate_limited', `Çok sık gönderildi; ${wait} sn sonra tekrar dene.`, { 'retry-after': String(wait) });
      }
      sendJson(res, 202, deps.relay.push(device, body));
    },
  },
  {
    method: 'GET', path: '/v1/assistant/relay', access: ['headunit'],
    handle({ res, url, deps }) {
      const after = queryInt(url.searchParams, 'after', 0, 0, Number.MAX_SAFE_INTEGER);
      sendJson(res, 200, deps.relay.pull(after));
    },
  },
  {
    method: 'GET', path: `${RELAY_PREFIX}*`, access: ['phone'],
    handle({ res, rest, device, deps }) {
      if (!device) return;
      if (!/^[1-9]\d{0,15}$/.test(rest)) throw invalid('İleti kimliği pozitif tam sayı olmalı');
      const st = deps.relay.status(Number(rest), device.id);
      if (!st) throw notFound('Böyle bir ileti yok');
      sendJson(res, 200, st);
    },
  },
];
