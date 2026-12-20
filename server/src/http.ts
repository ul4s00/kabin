import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ApiError } from '../../src/shared/api.js';

/** İşleyicilerin fırlattığı, istemciye olduğu gibi dönen hata. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const invalid = (message: string): HttpError => new HttpError(400, 'invalid', message);
export const notFound = (message = 'Bulunamadı'): HttpError => new HttpError(404, 'not_found', message);

const API_HEADERS: Record<string, string> = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export function setBaseHeaders(res: ServerResponse): void {
  for (const [k, v] of Object.entries(API_HEADERS)) res.setHeader(k, v);
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('content-length', Buffer.byteLength(text));
  res.end(text);
}

export function sendNoContent(res: ServerResponse): void {
  res.statusCode = 204;
  res.end();
}

export function sendError(res: ServerResponse, err: HttpError): void {
  for (const [k, v] of Object.entries(err.headers)) res.setHeader(k, v);
  const body: ApiError = { error: err.code, message: err.message };
  sendJson(res, err.status, body);
}

// Okunmamış gövde kalabileceği için bağlantı kapatılır.
const tooLarge = (limit: number): HttpError =>
  new HttpError(413, 'too_large', `Gövde en fazla ${Math.floor(limit / 1024)} KB olabilir`, { connection: 'close' });

/**
 * Gövdeyi en fazla `limit` bayta kadar okur ve JSON olarak çözer.
 * Sınır aşılırsa 413, JSON değilse 400.
 */
export async function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  const declared = Number(req.headers['content-length'] ?? NaN);
  if (Number.isFinite(declared) && declared > limit) {
    throw tooLarge(limit);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      throw tooLarge(limit);
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim() === '') throw invalid('Gövde boş');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw invalid('Gövde geçerli JSON değil');
  }
}

/** `?limit=` gibi tam sayı sorgu parametreleri; yoksa varsayılan, geçersizse 400. */
export function queryInt(q: URLSearchParams, key: string, fallback: number, min: number, max: number): number {
  const raw = q.get(key);
  if (raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw invalid(`${key} ${min}–${max} arası tam sayı olmalı`);
  return n;
}
