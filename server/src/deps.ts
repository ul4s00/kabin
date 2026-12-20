import { AnthropicProvider } from './ai/anthropic.js';
import { ChatHistory } from './ai/history.js';
import type { AiProvider } from './ai/provider.js';
import { RateLimiter } from './ai/rateLimit.js';
import { RelayQueue } from './ai/relay.js';
import { AssistantService } from './ai/service.js';
import { DeviceTokens } from './auth.js';
import type { ServerConfig } from './config.js';
import { openDatabase } from './db.js';
import type { Logger } from './log.js';
import type { AppDeps } from './router.js';

/** Ayarlardan uygulama bağımlılıklarını kurar. `provider` verilirse (testler) o kullanılır. */
export function buildDeps(config: ServerConfig, log: Logger, provider?: AiProvider | null, now: () => number = Date.now): AppDeps {
  const db = openDatabase(config.dbPath);
  const ai = config.ai;
  const chosen = provider !== undefined ? provider
    : ai.apiKey ? new AnthropicProvider({ ...ai, apiKey: ai.apiKey }) : null;
  const history = new ChatHistory(db, ai.historyTurns, ai.historyTtlMin, now);
  const assistant = new AssistantService({
    provider: chosen, limiter: new RateLimiter(ai.ratePerMinute, now), timeoutMs: ai.timeoutMs, log, db, history, now,
  });
  const relay = new RelayQueue(db, ai.relayTtlS * 1000, now);
  return {
    config, db, tokens: new DeviceTokens(db, now), assistant, relay,
    relayLimiter: new RateLimiter(ai.relayPerMinute, now), log, now,
  };
}
