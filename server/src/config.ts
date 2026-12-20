import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Sunucu ayarları. Hepsi ortam değişkenlerinden okunur; sayılar kodun içine
 * gömülmez. Örnek: server/.env.example
 */
export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  phoneDir: string;
  releasesDir: string;
  corsOrigins: string[];
  serverVersion: string;
  bodyLimitBytes: number;
  ai: AiConfig;
}

export interface AiConfig {
  apiKey: string | null;
  model: string;
  maxTokens: number;
  timeoutMs: number;
  ratePerMinute: number;
  baseUrl: string;
  /** Sohbet belleği: cihaz başına son kaç soru-yanıt turu (0: kapalı) */
  historyTurns: number;
  /** Bu kadar dakikadan eski turlar bağlama girmez (konu kapanmış sayılır) */
  historyTtlMin: number;
  /** Kafa ünitesinde seslendirme kuyruğundaki iletinin ömrü (sn) */
  relayTtlS: number;
  /** Seslendirme kuyruğuna cihaz başına dakikalık ileti sınırı */
  relayPerMinute: number;
}

export const DEFAULTS = {
  port: 8787,
  host: '127.0.0.1',
  dataDir: './data',
  phoneDir: './dist-phone',
  bodyLimitBytes: 256 * 1024,
  corsOrigins: ['https://appassets.androidplatform.net', 'http://localhost:5180', 'http://localhost:5190'],
  aiModel: 'claude-haiku-5-5',
  aiMaxTokens: 1024,
  // İstemci (ServerProvider) 8 sn'de vazgeçiyor; sunucu ondan önce yanıt vermeli.
  aiTimeoutMs: 7000,
  aiRatePerMinute: 10,
  aiBaseUrl: 'https://api.anthropic.com',
  aiHistoryTurns: 6,
  aiHistoryTtlMin: 30,
  // Geç okunan yanıt yanıltıcı olabilir (araç durumu değişmiş olabilir): kısa ömür.
  relayTtlS: 120,
  relayPerMinute: 20,
} as const;

type Env = Record<string, string | undefined>;

function intFrom(env: Env, key: string, fallback: number, min: number, max: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${key} geçersiz: "${raw}" (${min}–${max} arası tam sayı olmalı)`);
  }
  return n;
}

function strFrom(env: Env, key: string, fallback: string): string {
  const raw = env[key]?.trim();
  return raw ? raw : fallback;
}

function readPackageVersion(cwd: string): string {
  try {
    const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as { version?: unknown };
    return typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function loadConfig(env: Env = process.env, cwd: string = process.cwd()): ServerConfig {
  const dataDir = resolve(cwd, strFrom(env, 'KABIN_DATA_DIR', DEFAULTS.dataDir));
  const corsRaw = env.KABIN_CORS_ORIGINS;
  const corsOrigins = corsRaw !== undefined && corsRaw.trim() !== ''
    ? corsRaw.split(',').map((s) => s.trim().replace(/\/$/, '')).filter((s) => s !== '')
    : [...DEFAULTS.corsOrigins];
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  return {
    port: intFrom(env, 'KABIN_PORT', DEFAULTS.port, 0, 65535),
    host: strFrom(env, 'KABIN_HOST', DEFAULTS.host),
    dataDir,
    dbPath: join(dataDir, 'kabin.db'),
    phoneDir: resolve(cwd, strFrom(env, 'KABIN_PHONE_DIR', DEFAULTS.phoneDir)),
    releasesDir: resolve(cwd, strFrom(env, 'KABIN_RELEASES_DIR', join(dataDir, 'releases'))),
    corsOrigins,
    serverVersion: env.npm_package_version ?? readPackageVersion(cwd),
    bodyLimitBytes: DEFAULTS.bodyLimitBytes,
    ai: {
      apiKey: apiKey ? apiKey : null,
      model: strFrom(env, 'KABIN_AI_MODEL', DEFAULTS.aiModel),
      maxTokens: intFrom(env, 'KABIN_AI_MAX_TOKENS', DEFAULTS.aiMaxTokens, 64, 16000),
      timeoutMs: intFrom(env, 'KABIN_AI_TIMEOUT_MS', DEFAULTS.aiTimeoutMs, 1000, 120000),
      ratePerMinute: intFrom(env, 'KABIN_AI_RATE_PER_MIN', DEFAULTS.aiRatePerMinute, 1, 1000),
      baseUrl: DEFAULTS.aiBaseUrl,
      historyTurns: intFrom(env, 'KABIN_AI_HISTORY_TURNS', DEFAULTS.aiHistoryTurns, 0, 20),
      historyTtlMin: intFrom(env, 'KABIN_AI_HISTORY_TTL_MIN', DEFAULTS.aiHistoryTtlMin, 1, 1440),
      relayTtlS: intFrom(env, 'KABIN_RELAY_TTL_S', DEFAULTS.relayTtlS, 10, 3600),
      relayPerMinute: intFrom(env, 'KABIN_RELAY_PER_MIN', DEFAULTS.relayPerMinute, 1, 1000),
    },
  };
}
