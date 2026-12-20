/** Uygulama verisi: sunucudan (ya da örnekten) tek seferde yüklenir, bölüm bölüm hata taşır. */
import type { MaintenanceState, ParkLocation, VehicleSnapshot } from '../../src/shared/api';
import type { TripRecord } from '../../src/core/trip/TripComputer';
import type { DataOrigin } from '../../src/core/types';
import { ApiFailure, type FailureKind, type Fetched } from './api';
import type { Backend } from './backend';
import type { OriginPref } from './prefs';

export interface Section<T> {
  value: Fetched<T> | null;
  error: string | null;
  failure: FailureKind | null;
}

export interface AppState {
  loading: boolean;
  loadedOnce: boolean;
  /** Ekranlarda gösterilen araç verisinin kaynağı (auto çözüldükten sonra) */
  origin: DataOrigin;
  snapshot: Section<VehicleSnapshot | null>;
  trips: Section<TripRecord[]>;
  maintenance: Section<MaintenanceState | null>;
  park: Section<ParkLocation | null>;
  parkHistory: Section<ParkLocation[]>;
  unauthorized: boolean;
}

const none = <T>(): Section<T> => ({ value: null, error: null, failure: null });

export function emptyState(): AppState {
  return {
    loading: false, loadedOnce: false, origin: 'real', unauthorized: false,
    snapshot: none(), trips: none(), maintenance: none(), park: none(), parkHistory: none(),
  };
}

export const TRIP_LIMIT = 50;
export const PARK_HISTORY_LIMIT = 20;

async function section<T>(p: Promise<Fetched<T>>): Promise<Section<T>> {
  try {
    return { value: await p, error: null, failure: null };
  } catch (err) {
    if (err instanceof ApiFailure) return { value: null, error: err.message, failure: err.kind };
    return { value: null, error: 'Beklenmeyen bir hata oluştu', failure: null };
  }
}

/** auto: gerçek anlık görüntü varsa gerçek, yoksa simülasyon. */
async function resolveSnapshot(backend: Backend, pref: OriginPref): Promise<{ origin: DataOrigin; snap: Section<VehicleSnapshot | null> }> {
  const first: DataOrigin = pref === 'sim' ? 'sim' : 'real';
  const snap = await section(backend.snapshot(first));
  if (pref === 'auto' && !snap.error && snap.value && snap.value.data === null) {
    const sim = await section(backend.snapshot('sim'));
    if (!sim.error && sim.value?.data) return { origin: 'sim', snap: sim };
  }
  return { origin: first, snap };
}

export async function loadAll(backend: Backend, pref: OriginPref): Promise<Omit<AppState, 'loading' | 'loadedOnce'>> {
  const parkP = section(backend.park());
  const histP = section(backend.parkHistory(PARK_HISTORY_LIMIT));
  const { origin, snap } = await resolveSnapshot(backend, pref);
  const [trips, maintenance, park, parkHistory] = await Promise.all([
    section(backend.trips(origin, TRIP_LIMIT)), section(backend.maintenance(origin)), parkP, histP,
  ]);
  const all = [snap, trips, maintenance, park, parkHistory];
  const unauthorized = all.some((s) => s.failure === 'unauthorized');
  return { origin, snapshot: snap, trips, maintenance, park, parkHistory, unauthorized };
}

/** En eski "alındı" zamanı ve çevrimdışı mı (üst çubuk için). */
export function freshness(s: AppState): { fetchedAt: number | null; offline: boolean } {
  const vals: { fetchedAt: number; offline: boolean }[] = [];
  for (const x of [s.snapshot.value, s.trips.value, s.maintenance.value, s.park.value]) if (x) vals.push(x);
  if (vals.length === 0) return { fetchedAt: null, offline: false };
  const offline = vals.some((v) => v.offline);
  const fetchedAt = Math.min(...vals.map((v) => v.fetchedAt));
  return { fetchedAt, offline };
}
