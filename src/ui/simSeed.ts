import type { MaintenanceBook } from '../core/maintenance/maintenance';
import { createRng } from '../core/sim/random';
import type { KeyValueStore } from '../core/store/kv';
import type { TripRecord } from '../core/trip/TripComputer';
import type { TripStore } from '../core/trip/TripStore';
import { isoToday } from './format';

const SEED_TRIPS = 12;
const DAY_MS = 86_400_000;

/**
 * Simülasyon kayıtları boşsa örnek veriler: bakım geçmişi ve birkaç yolculuk.
 * Yalnızca `sim` alanına yazılır; gerçek kayıtlara asla dokunmaz.
 */
export function seedSimData(data: KeyValueStore, book: MaintenanceBook, trips: TripStore): void {
  if (!data.get('seeded', false)) {
    book.setOdometer(98400);
    const today = new Date();
    const ago = (months: number) => isoToday(new Date(today.getFullYear(), today.getMonth() - months, today.getDate()));
    book.markDone('oil', 84200, ago(11));
    book.markDone('fuel-filter', 70100, ago(20));
    book.markDone('air-filter', 84200, ago(11));
    book.markDone('cabin-filter', 84200, ago(11));
    book.markDone('brake-fluid', null, ago(14));
    data.set('seeded', true);
  }
  if (!data.get('seeded.trips', false) && trips.list('sim').length === 0) {
    for (const t of sampleTrips(Date.now())) trips.add(t);
    data.set('seeded.trips', true);
  }
}

/** Belirlenimli örnek yolculuklar (eskiden yeniye). */
export function sampleTrips(now: number): TripRecord[] {
  const rng = createRng(4242);
  const out: TripRecord[] = [];
  for (let i = SEED_TRIPS; i >= 1; i--) {
    const highway = rng() < 0.3;
    const distanceKm = Math.round((highway ? 35 + rng() * 60 : 4 + rng() * 18) * 10) / 10;
    const avgKmh = highway ? 78 + rng() * 22 : 24 + rng() * 14;
    const movingS = Math.round((distanceKm / avgKmh) * 3600);
    const idleS = Math.round(movingS * (highway ? 0.04 : 0.22) * (0.6 + rng() * 0.8));
    const avgL100 = Math.round((highway ? 4.6 + rng() * 0.9 : 5.6 + rng() * 2.1) * 10) / 10;
    const startedAt = now - i * 1.6 * DAY_MS - Math.round(rng() * 6) * 3_600_000;
    const durationS = movingS + idleS;
    out.push({
      id: `sim-${startedAt}`, origin: 'sim', startedAt, endedAt: startedAt + durationS * 1000,
      durationS, movingS, idleS, distanceKm, fuelL: Math.round(distanceKm * avgL100) / 100,
      maxKmh: Math.round(avgKmh * (highway ? 1.35 : 1.9)), avgKmh, avgL100,
      fuelMethod: 'maf-diesel', maxCoolantC: 88 + Math.round(rng() * 6),
    });
  }
  return out;
}
