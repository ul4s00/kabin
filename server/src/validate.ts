import type { DataOrigin } from '../../src/core/types.js';
import { invalid } from './http.js';

/**
 * Elle yazılmış küçük doğrulayıcılar. Her biri yanlışta 400
 * `{ error: "invalid", message }` fırlatır; mesaj alanın yolunu söyler.
 * Bilinmeyen alanlar yok sayılır: şemalar yalnızca bilinen alanları kopyalar.
 */
export type Obj = Record<string, unknown>;

const MAX_ABS = 1e12;

export function obj(v: unknown, path: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw invalid(`${path} nesne olmalı`);
  return v as Obj;
}

export function num(o: Obj, key: string, path: string, min = -MAX_ABS, max = MAX_ABS): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw invalid(`${path}.${key} sayı olmalı`);
  if (v < min || v > max) throw invalid(`${path}.${key} ${min}–${max} aralığında olmalı`);
  return v;
}

/** Zorunlu alan; değeri sayı ya da null olabilir. */
export function numOrNull(o: Obj, key: string, path: string, min = -MAX_ABS, max = MAX_ABS): number | null {
  if (o[key] === null) return null;
  if (o[key] === undefined) throw invalid(`${path}.${key} eksik (sayı ya da null olmalı)`);
  return num(o, key, path, min, max);
}

/** İsteğe bağlı alan: yoksa ya da null ise null. */
export function optNum(o: Obj, key: string, path: string, min = -MAX_ABS, max = MAX_ABS): number | null {
  if (o[key] === null || o[key] === undefined) return null;
  return num(o, key, path, min, max);
}

export function int(o: Obj, key: string, path: string, min: number, max: number): number {
  const v = num(o, key, path, min, max);
  if (!Number.isInteger(v)) throw invalid(`${path}.${key} tam sayı olmalı`);
  return v;
}

export function bool(o: Obj, key: string, path: string): boolean {
  const v = o[key];
  if (typeof v !== 'boolean') throw invalid(`${path}.${key} true/false olmalı`);
  return v;
}

export function str(o: Obj, key: string, path: string, min: number, max: number): string {
  const v = o[key];
  if (typeof v !== 'string') throw invalid(`${path}.${key} metin olmalı`);
  if (v.length < min || v.length > max) throw invalid(`${path}.${key} ${min}–${max} karakter olmalı`);
  return v;
}

export function strOrNull(o: Obj, key: string, path: string, max: number): string | null {
  if (o[key] === null) return null;
  if (o[key] === undefined) throw invalid(`${path}.${key} eksik (metin ya da null olmalı)`);
  return str(o, key, path, 0, max);
}

export function optStr(o: Obj, key: string, path: string, max: number): string | undefined {
  if (o[key] === undefined || o[key] === null) return undefined;
  return str(o, key, path, 0, max);
}

export function oneOf<T extends string>(o: Obj, key: string, path: string, values: readonly T[]): T {
  const v = o[key];
  if (typeof v !== 'string' || !(values as readonly string[]).includes(v)) {
    throw invalid(`${path}.${key} şunlardan biri olmalı: ${values.join(', ')}`);
  }
  return v as T;
}

export function arr(o: Obj, key: string, path: string, max: number): unknown[] {
  const v = o[key];
  if (!Array.isArray(v)) throw invalid(`${path}.${key} dizi olmalı`);
  if (v.length > max) throw invalid(`${path}.${key} en fazla ${max} öğe olabilir`);
  return v;
}

export const ORIGINS: readonly DataOrigin[] = ['real', 'sim'];

export function origin(o: Obj, path: string): DataOrigin {
  return oneOf(o, 'origin', path, ORIGINS);
}

/** Sorgudaki `?origin=` zorunludur: iki kaynak hiçbir zaman birlikte dönmez. */
export function queryOrigin(q: URLSearchParams): DataOrigin {
  const v = q.get('origin');
  if (v !== 'real' && v !== 'sim') throw invalid('origin sorgu parametresi real ya da sim olmalı');
  return v;
}
