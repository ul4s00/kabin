import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { request, type AddressInfo, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeviceKind } from '../../src/shared/api';
import type { AiProvider } from '../../server/src/ai/provider';
import { createApp } from '../../server/src/app';
import { loadConfig } from '../../server/src/config';
import { buildDeps } from '../../server/src/deps';
import type { Logger } from '../../server/src/log';
import type { AppDeps } from '../../server/src/router';

/** Geçici veri klasörü ve rastgele portla gerçek bir sunucu başlatır. */
export interface TestServer {
  base: string;
  port: number;
  dir: string;
  deps: AppDeps;
  logs: string[];
  token(kind: DeviceKind, name?: string): string;
  close(): Promise<void>;
}

export interface StartOptions {
  env?: Record<string, string>;
  /** undefined: ayarlardan (anahtar yoksa yapılandırılmamış) · null: kapalı */
  provider?: AiProvider | null;
  /** Sunucu saati (TTL testleri için) */
  now?: () => number;
}

export async function startServer(opts: StartOptions = {}): Promise<TestServer> {
  const dir = mkdtempSync(join(tmpdir(), 'kabin-test-'));
  mkdirSync(join(dir, 'phone'));
  const config = loadConfig({
    KABIN_DATA_DIR: join(dir, 'data'),
    KABIN_PHONE_DIR: join(dir, 'phone'),
    KABIN_RELEASES_DIR: join(dir, 'releases'),
    ...opts.env,
  }, dir);
  const logs: string[] = [];
  const log: Logger = { info: (m) => { logs.push(m); }, error: (m) => { logs.push(m); } };
  const deps = buildDeps(config, log, opts.provider, opts.now);
  const server: Server = createApp(deps);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', () => resolve()); });
  const port = (server.address() as AddressInfo).port;
  return {
    base: `http://127.0.0.1:${port}`,
    port,
    dir,
    deps,
    logs,
    token: (kind, name = `test-${kind}`) => deps.tokens.create(name, kind).token,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => { server.close(() => resolve()); });
      deps.db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function auth(token: string, extra: Record<string, string> = {}): Record<string, string> {
  return { authorization: `Bearer ${token}`, ...extra };
}

export function jsonInit(method: string, token: string | null, body: unknown): RequestInit {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return { method, headers, body: typeof body === 'string' ? body : JSON.stringify(body) };
}

/**
 * fetch URL'yi normalleştirir (`..` segmentlerini siler). Yol kaçışı
 * denemeleri için ham HTTP isteği gerekir.
 */
export function rawGet(port: number, path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'GET', headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => { chunks.push(c); });
      res.on('end', () => { resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', (e: Error) => { reject(e); });
    req.end();
  });
}

export const NOW = Date.UTC(2026, 11, 20, 9, 0, 0);
