import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { DeviceKind } from '../../src/shared/api.js';
import type { RateLimiter } from './ai/rateLimit.js';
import type { RelayQueue } from './ai/relay.js';
import type { AssistantService } from './ai/service.js';
import type { Device, DeviceTokens } from './auth.js';
import type { ServerConfig } from './config.js';
import type { Logger } from './log.js';

/** Uygulamanın paylaşılan bağımlılıkları (testlerde sahteleri verilebilir). */
export interface AppDeps {
  config: ServerConfig;
  db: DatabaseSync;
  tokens: DeviceTokens;
  assistant: AssistantService;
  /** Kafa ünitesinde seslendirme kuyruğu (iPhone → ünite) */
  relay: RelayQueue;
  relayLimiter: RateLimiter;
  log: Logger;
  now: () => number;
}

export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  /** Bulunan cihaz; `auth: 'none'` uçlarında null. */
  device: Device | null;
  /** Yol öneki eşleşmesinde önekten sonraki kısım (ör. `/app/` sonrası). */
  rest: string;
  deps: AppDeps;
}

/** `'none'`: kimlik gerekmez · `'any'`: geçerli her cihaz · liste: yalnızca bu türler */
export type Access = 'none' | 'any' | readonly DeviceKind[];

export interface Route {
  method: 'GET' | 'POST' | 'PUT';
  /** Tam yol; `*` ile biterse önek eşleşmesi. */
  path: string;
  access: Access;
  /** GET uçları HEAD isteğine de yanıt versin mi (statik dosyalar) */
  head?: boolean;
  handle(ctx: RouteContext): Promise<void> | void;
}

export type RouteMatch = { route: Route; rest: string } | 'method_not_allowed' | null;

function pathMatch(route: Route, pathname: string): string | null {
  if (route.path.endsWith('*')) {
    const prefix = route.path.slice(0, -1);
    return pathname.startsWith(prefix) ? pathname.slice(prefix.length) : null;
  }
  return pathname === route.path ? '' : null;
}

export function findRoute(routes: readonly Route[], method: string, pathname: string): RouteMatch {
  let pathSeen = false;
  for (const route of routes) {
    const rest = pathMatch(route, pathname);
    if (rest === null) continue;
    pathSeen = true;
    if (route.method === method || (method === 'HEAD' && route.method === 'GET' && route.head === true)) {
      return { route, rest };
    }
  }
  return pathSeen ? 'method_not_allowed' : null;
}
