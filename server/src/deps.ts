import { AnthropicProvider } from './ai/anthropic.js';
import type { AiProvider } from './ai/provider.js';
import { RateLimiter } from './ai/rateLimit.js';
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
  const assistant = new AssistantService(chosen, new RateLimiter(ai.ratePerMinute, now), ai.timeoutMs, log);
  return { config, db, tokens: new DeviceTokens(db, now), assistant, log, now };
}
