import type { DatabaseSync } from 'node:sqlite';
import { dueInfo, type DueInfo } from '../../../src/core/maintenance/maintenance.js';
import type { TripRecord } from '../../../src/core/trip/TripComputer.js';
import type { DataOrigin } from '../../../src/core/types.js';
import type { MaintenanceState, VehicleSnapshot } from '../../../src/shared/api.js';

/**
 * Asistan bağlamı için sunucudaki son kayıtlar: anlık durum, bakım, son
 * yolculuk. Her zaman tek bir kaynaktan (real ya da sim) okunur.
 */
export interface VehicleContext {
  origin: DataOrigin;
  snapshot: VehicleSnapshot | null;
  /** Önem sırasına göre (zamanı gelen → yaklaşan → normal); bilinmeyenler hariç */
  maintenance: DueInfo[];
  odometerKm: number | null;
  lastTrip: TripRecord | null;
}

const RANK: Record<DueInfo['state'], number> = { due: 0, soon: 1, ok: 2, unknown: 3 };

function parse<T>(row: Record<string, unknown> | undefined): T | null {
  if (!row) return null;
  try { return JSON.parse(String(row.body)) as T; } catch { return null; }
}

export function loadVehicleContext(db: DatabaseSync, origin: DataOrigin, now: number): VehicleContext {
  const snapshot = parse<VehicleSnapshot>(db.prepare('SELECT body FROM snapshots WHERE origin = ?').get(origin));
  const book = parse<MaintenanceState>(db.prepare('SELECT body FROM maintenance WHERE origin = ?').get(origin));
  const lastTrip = parse<TripRecord>(db.prepare(
    'SELECT body FROM trips WHERE origin = ? ORDER BY started_at DESC LIMIT 1').get(origin));
  // Kilometre yalnızca artar: iki kayıttan büyük olanı (biri yoksa diğeri)
  const odos = [snapshot?.odometerKm, book?.odometerKm].filter((v): v is number => typeof v === 'number');
  const odometerKm = odos.length ? Math.max(...odos) : null;
  const maintenance = (book?.items ?? [])
    .map((it) => dueInfo(it, odometerKm, now))
    .filter((d) => d.state !== 'unknown')
    .sort((a, b) => RANK[a.state] - RANK[b.state]);
  return { origin, snapshot, maintenance, odometerKm, lastTrip };
}

/** Bağlamda hiç kayıt yok mu (yeni kurulum) */
export function isEmptyContext(c: VehicleContext): boolean {
  return c.snapshot === null && c.maintenance.length === 0 && c.lastTrip === null;
}
