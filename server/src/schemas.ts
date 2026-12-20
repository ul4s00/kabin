import type { FuelMethod } from '../../src/core/fuel/FuelEstimator.js';
import type { MaintenanceItem } from '../../src/core/maintenance/maintenance.js';
import type { TripRecord } from '../../src/core/trip/TripComputer.js';
import type { SensorKey, SensorValues } from '../../src/core/types.js';
import type {
  AssistantRequest, DeviceKind, MaintenanceState, ParkLocation, RelayRequest, SnapshotAlert, VehicleSnapshot,
} from '../../src/shared/api.js';
import { invalid } from './http.js';
import {
  arr, bool, int, num, numOrNull, obj, oneOf, optNum, optStr, origin, str, strOrNull, type Obj,
} from './validate.js';

/** Sözleşmedeki gövdelerin doğrulayıcıları. Dönen nesne yalnızca bilinen alanları içerir. */

// src/core/types.ts → SENSOR_KEYS ile aynı sıra; tip denetimi eksik/fazla anahtarı yakalar.
const SENSOR_KEYS = [
  'speedKmh', 'rpm', 'coolantC', 'intakeC', 'batteryV', 'engineLoadPct',
  'throttlePct', 'mafGs', 'mapKpa', 'fuelRateLh',
] as const satisfies readonly SensorKey[];
type MissingSensor = Exclude<SensorKey, (typeof SENSOR_KEYS)[number]>;
const allSensorsListed: MissingSensor extends never ? true : false = true;
void allSensorsListed;

const FUEL_METHODS: readonly FuelMethod[] = ['pid', 'maf-diesel', 'none'];
const ALERT_KINDS: readonly SnapshotAlert['kind'][] = ['info', 'warn', 'critical'];
const PARK_SOURCES: readonly ParkLocation['source'][] = ['headunit', 'phone', 'shortcut'];
/** 2000-01-01 ile 2100-01-01 arası ms zaman damgası */
const T_MIN = 946_684_800_000;
const T_MAX = 4_102_444_800_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function sensors(o: Obj, path: string): SensorValues {
  const out = {} as SensorValues;
  for (const key of SENSOR_KEYS) out[key] = numOrNull(o, key, path);
  return out;
}

export function parseSnapshot(body: unknown): VehicleSnapshot {
  const p = 'snapshot';
  const o = obj(body, p);
  const alerts = arr(o, 'alerts', p, 50).map((a, i): SnapshotAlert => {
    const ap = `${p}.alerts[${i}]`;
    const ao = obj(a, ap);
    return { id: str(ao, 'id', ap, 1, 64), kind: oneOf(ao, 'kind', ap, ALERT_KINDS), text: str(ao, 'text', ap, 1, 300) };
  });
  const dtcs = arr(o, 'dtcs', p, 100).map((d, i) => {
    if (typeof d !== 'string' || d.length < 1 || d.length > 16) throw invalid(`${p}.dtcs[${i}] 1–16 karakter metin olmalı`);
    return d;
  });
  let trip: VehicleSnapshot['trip'] = null;
  if (o.trip !== null) {
    if (o.trip === undefined) throw invalid(`${p}.trip eksik (nesne ya da null olmalı)`);
    const tp = `${p}.trip`;
    const to = obj(o.trip, tp);
    trip = {
      startedAt: num(to, 'startedAt', tp, T_MIN, T_MAX),
      distanceKm: num(to, 'distanceKm', tp, 0, 1e6),
      durationS: num(to, 'durationS', tp, 0, 1e7),
      avgL100: numOrNull(to, 'avgL100', tp, 0, 1000),
    };
  }
  return {
    ...sensors(o, p),
    at: num(o, 'at', p, T_MIN, T_MAX),
    origin: origin(o, p),
    connected: bool(o, 'connected', p),
    ignitionOn: bool(o, 'ignitionOn', p),
    odometerKm: numOrNull(o, 'odometerKm', p, 0, 1e7),
    alerts,
    dtcs,
    trip,
  };
}

export function parseTrip(v: unknown, path: string): TripRecord {
  const o = obj(v, path);
  return {
    id: str(o, 'id', path, 1, 100),
    origin: origin(o, path),
    startedAt: num(o, 'startedAt', path, T_MIN, T_MAX),
    endedAt: num(o, 'endedAt', path, T_MIN, T_MAX),
    durationS: num(o, 'durationS', path, 0, 1e7),
    movingS: num(o, 'movingS', path, 0, 1e7),
    idleS: num(o, 'idleS', path, 0, 1e7),
    distanceKm: num(o, 'distanceKm', path, 0, 1e6),
    fuelL: num(o, 'fuelL', path, 0, 1e5),
    maxKmh: num(o, 'maxKmh', path, 0, 400),
    avgKmh: numOrNull(o, 'avgKmh', path, 0, 400),
    avgL100: numOrNull(o, 'avgL100', path, 0, 1000),
    fuelMethod: oneOf(o, 'fuelMethod', path, FUEL_METHODS),
    maxCoolantC: numOrNull(o, 'maxCoolantC', path, -60, 200),
  };
}

export function parseTripSync(body: unknown): TripRecord[] {
  const o = obj(body, 'gövde');
  return arr(o, 'trips', 'gövde', 500).map((t, i) => parseTrip(t, `trips[${i}]`));
}

function parseMaintenanceItem(v: unknown, path: string): MaintenanceItem {
  const o = obj(v, path);
  const lastDate = strOrNull(o, 'lastDate', path, 10);
  if (lastDate !== null && !ISO_DATE.test(lastDate)) throw invalid(`${path}.lastDate YYYY-AA-GG biçiminde olmalı`);
  const item: MaintenanceItem = {
    id: str(o, 'id', path, 1, 64),
    title: str(o, 'title', path, 1, 120),
    intervalKm: numOrNull(o, 'intervalKm', path, 0, 1e6),
    intervalMonths: numOrNull(o, 'intervalMonths', path, 0, 600),
    lastKm: numOrNull(o, 'lastKm', path, 0, 1e7),
    lastDate,
  };
  const note = optStr(o, 'note', path, 500);
  if (note !== undefined) item.note = note;
  return item;
}

/** PUT /v1/maintenance: `updatedAt` istemciden alınmaz, sunucu koyar. */
export function parseMaintenance(body: unknown, now: number): MaintenanceState {
  const p = 'maintenance';
  const o = obj(body, p);
  return {
    origin: origin(o, p),
    odometerKm: numOrNull(o, 'odometerKm', p, 0, 1e7),
    items: arr(o, 'items', p, 100).map((it, i) => parseMaintenanceItem(it, `${p}.items[${i}]`)),
    updatedAt: now,
  };
}

/**
 * POST /v1/park. Kestirmeler'den gelen istekler kolay yazılsın diye
 * `at`, `accuracyM` ve `source` isteğe bağlıdır: `at` yoksa sunucu zamanı,
 * `source` yoksa jetonun cihaz türü kullanılır.
 */
export function parsePark(body: unknown, now: number, deviceKind: DeviceKind): ParkLocation {
  const p = 'park';
  const o = obj(body, p);
  const loc: ParkLocation = {
    lat: num(o, 'lat', p, -90, 90),
    lon: num(o, 'lon', p, -180, 180),
    accuracyM: optNum(o, 'accuracyM', p, 0, 1e6),
    at: o.at === undefined || o.at === null ? now : int(o, 'at', p, T_MIN, T_MAX),
    source: o.source === undefined || o.source === null ? deviceKind : oneOf(o, 'source', p, PARK_SOURCES),
  };
  const note = optStr(o, 'note', p, 200);
  if (note !== undefined) loc.note = note;
  return loc;
}

export function parseAssistant(body: unknown): AssistantRequest {
  const p = 'assistant';
  const o = obj(body, p);
  const utterance = str(o, 'utterance', p, 1, 1000);
  if (utterance.trim() === '') throw invalid(`${p}.utterance boş olamaz`);
  let vehicle: AssistantRequest['vehicle'] = null;
  if (o.vehicle !== null && o.vehicle !== undefined) {
    const vp = `${p}.vehicle`;
    const vo = obj(o.vehicle, vp);
    vehicle = {
      origin: origin(vo, vp),
      speedKmh: numOrNull(vo, 'speedKmh', vp, 0, 400),
      coolantC: numOrNull(vo, 'coolantC', vp, -60, 200),
      batteryV: numOrNull(vo, 'batteryV', vp, 0, 40),
    };
  }
  const memory: Record<string, string> = {};
  if (o.memory !== undefined && o.memory !== null) {
    const mo = obj(o.memory, `${p}.memory`);
    const entries = Object.entries(mo);
    if (entries.length > 50) throw invalid(`${p}.memory en fazla 50 kayıt olabilir`);
    for (const [k, v] of entries) {
      if (k.length > 64 || typeof v !== 'string' || v.length > 300) {
        throw invalid(`${p}.memory anahtarları ≤64, değerleri ≤300 karakter metin olmalı`);
      }
      memory[k] = v;
    }
  }
  const req: AssistantRequest = { utterance, driving: bool(o, 'driving', p), vehicle, memory };
  if (o.origin !== undefined && o.origin !== null) req.origin = origin(o, p);
  if (o.newConversation !== undefined && o.newConversation !== null) req.newConversation = bool(o, 'newConversation', p);
  return req;
}

/** POST /v1/assistant/relay: seslendirilecek metin ve isteğe bağlı soru. */
export function parseRelay(body: unknown): RelayRequest {
  const p = 'relay';
  const o = obj(body, p);
  const text = str(o, 'text', p, 1, 600).trim();
  if (text === '') throw invalid(`${p}.text boş olamaz`);
  const req: RelayRequest = { text };
  const question = optStr(o, 'question', p, 300)?.trim();
  if (question) req.question = question;
  return req;
}
