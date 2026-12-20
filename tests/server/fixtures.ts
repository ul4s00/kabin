import type { TripRecord } from '../../src/core/trip/TripComputer';
import type { DataOrigin } from '../../src/core/types';
import type { VehicleSnapshot } from '../../src/shared/api';
import { NOW } from './helpers';

export function snapshot(origin: DataOrigin, over: Partial<VehicleSnapshot> = {}): VehicleSnapshot {
  return {
    speedKmh: 52, rpm: 1800, coolantC: 89, intakeC: 24, batteryV: 14.1, engineLoadPct: 31,
    throttlePct: 12, mafGs: 14.2, mapKpa: 120, fuelRateLh: null,
    at: NOW, origin, connected: true, ignitionOn: true, odometerKm: 123456,
    alerts: [{ id: 'a1', kind: 'info', text: 'Bilgi' }],
    dtcs: ['P0101'],
    trip: { startedAt: NOW - 600_000, distanceKm: 7.5, durationS: 600, avgL100: 5.4 },
    ...over,
  };
}

export function trip(id: string, origin: DataOrigin, startedAt: number): TripRecord {
  return {
    id, origin, startedAt, endedAt: startedAt + 1_200_000,
    durationS: 1200, movingS: 1000, idleS: 200, distanceKm: 15.2, fuelL: 0.9,
    maxKmh: 92, avgKmh: 54.7, avgL100: 5.9, fuelMethod: 'maf-diesel', maxCoolantC: 91,
  };
}

export function maintenanceBody(origin: DataOrigin, odometerKm: number): Record<string, unknown> {
  return {
    origin, odometerKm,
    items: [
      { id: 'oil', title: 'Motor yağı', intervalKm: 15000, intervalMonths: 12, lastKm: 120000, lastDate: '2026-03-01' },
      { id: 'tires', title: 'Lastik', intervalKm: null, intervalMonths: null, lastKm: null, lastDate: null, note: 'Kış lastiği' },
    ],
  };
}
