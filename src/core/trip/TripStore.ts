import { TRIP } from '../config';
import type { KeyValueStore } from '../store/kv';
import type { DataOrigin } from '../types';
import type { TripRecord } from './TripComputer';

/** Yolculuk geçmişi. Her kaynak (sim/real) kendi listesini tutar. */
export class TripStore {
  constructor(private readonly kv: KeyValueStore) {}

  private key(origin: DataOrigin): string { return `trips.${origin}`; }

  list(origin: DataOrigin): TripRecord[] {
    return this.kv.get<TripRecord[]>(this.key(origin), []).filter((t) => t.origin === origin);
  }

  add(trip: TripRecord): void {
    const list = [trip, ...this.list(trip.origin).filter((t) => t.id !== trip.id)].slice(0, TRIP.historyLimit);
    this.kv.set(this.key(trip.origin), list);
  }

  clear(origin: DataOrigin): void { this.kv.remove(this.key(origin)); }

  totals(origin: DataOrigin): { km: number; fuelL: number; trips: number } {
    const list = this.list(origin);
    return list.reduce((acc, t) => ({ km: acc.km + t.distanceKm, fuelL: acc.fuelL + t.fuelL, trips: acc.trips + 1 }),
      { km: 0, fuelL: 0, trips: 0 });
  }
}
