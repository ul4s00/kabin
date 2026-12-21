/**
 * Telefonda çevrimdışı yanıt: kafa ünitesinin kural tabanlı asistanı
 * (src/core/assistant) sunucudan gelen son kayıtlarla çalışır. Yalnızca araç
 * verisi niyetleri kabul edilir; navigasyon, müzik, tema gibi kafa ünitesine
 * özgü komutlar sunucu asistanına bırakılır.
 */
import { KvMemory } from '../../../src/core/assistant/memory';
import { OfflineProvider } from '../../../src/core/assistant/OfflineProvider';
import type { AssistantContext, ParkInfo } from '../../../src/core/assistant/types';
import { dueInfo, type DueInfo } from '../../../src/core/maintenance/maintenance';
import { MemoryStore } from '../../../src/core/store/kv';
import { TripComputer, type TripStats } from '../../../src/core/trip/TripComputer';
import { SENSOR_KEYS, emptySensors, type TelemetrySample } from '../../../src/core/types';
import type { VehicleSnapshot } from '../../../src/shared/api';
import type { AppState } from '../state';

/** Anlık duruma dayalı niyetler: kayıt bundan eskiyse yanıtın başına yaşı eklenir. */
const SNAPSHOT_INTENTS = new Set(['vehicle.coolant', 'vehicle.battery', 'vehicle.status', 'vehicle.dtc']);
export const PHONE_INTENTS: ReadonlySet<string> = new Set([
  ...SNAPSHOT_INTENTS, 'vehicle.fuel', 'dtc.explain', 'fuel.history', 'trip.last',
  'maintenance.left', 'maintenance.next', 'park.where',
]);
const STALE_MS = 5 * 60_000;
const RANK: Record<DueInfo['state'], number> = { due: 0, soon: 1, ok: 2, unknown: 3 };
const provider = new OfflineProvider();

export interface LocalReply { text: string; intent: string }

function sample(s: VehicleSnapshot): TelemetrySample {
  const out: TelemetrySample = { ...emptySensors(), t: s.at, origin: s.origin };
  for (const k of SENSOR_KEYS) out[k] = s[k];
  return out;
}

function liveTrip(s: VehicleSnapshot | null): TripStats | null {
  const t = s?.trip;
  if (!t) return null;
  return {
    ...TripComputer.empty(t.startedAt), distanceKm: t.distanceKm, durationS: t.durationS, avgL100: t.avgL100,
    fuelMethod: t.avgL100 === null ? 'none' : 'maf-diesel', fuelL: t.avgL100 === null ? 0 : (t.avgL100 * t.distanceKm) / 100,
  };
}

/** Uygulama durumundan asistan bağlamı (salt-okunur, tek kaynak: state.origin). */
export function phoneContext(state: AppState, now: number): AssistantContext {
  const snap = state.snapshot.value?.data ?? null;
  const book = state.maintenance.value?.data ?? null;
  const park = state.park.value?.data ?? null;
  const odo = Math.max(snap?.odometerKm ?? 0, book?.odometerKm ?? 0) || null;
  return {
    origin: state.origin,
    latest: () => (snap ? sample(snap) : null),
    trip: () => liveTrip(snap),
    dtcs: async () => snap?.dtcs ?? [],
    maintenance: () => (book?.items ?? []).map((it) => dueInfo(it, odo, now)).sort((a, b) => RANK[a.state] - RANK[b.state]),
    memory: new KvMemory(new MemoryStore()),
    now: () => new Date(now),
    online: () => false,
    driving: () => false,
    trips: () => state.trips.value?.data ?? [],
    parking: async (): Promise<ParkInfo | null> => (park
      ? { lat: park.lat, lon: park.lon, at: park.at, accuracyM: park.accuracyM, note: park.note } : null),
  };
}

function ageText(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 60 ? `${m} dakika` : m < 48 * 60 ? `${Math.round(m / 60)} saat` : `${Math.round(m / 1440)} gün`;
}

/** Araç verisi sorusuysa telefonda yanıtlar; değilse null (sunucuya gider). */
export async function localAnswer(text: string, state: AppState, now: number): Promise<LocalReply | null> {
  const r = await provider.respond(text, phoneContext(state, now));
  if (!r || !PHONE_INTENTS.has(r.intent)) return null;
  const snap = state.snapshot.value?.data ?? null;
  if (SNAPSHOT_INTENTS.has(r.intent)) {
    if (!snap) return null;
    if (now - snap.at > STALE_MS) return { text: `Son kayda göre (${ageText(now - snap.at)} önce): ${r.text}`, intent: r.intent };
  }
  return { text: r.text, intent: r.intent };
}
