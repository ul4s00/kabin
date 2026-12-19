import { TRIP } from '../config';
import { FuelEstimator, instantL100, type FuelMethod } from '../fuel/FuelEstimator';
import type { DataOrigin, TelemetrySample } from '../types';

export interface TripStats {
  startedAt: number;
  durationS: number;
  movingS: number;
  idleS: number;
  distanceKm: number;
  fuelL: number;
  maxKmh: number;
  avgKmh: number | null;      // hareket hâlindeki ortalama
  avgL100: number | null;
  instLh: number | null;
  instL100: number | null;
  fuelMethod: FuelMethod;
  maxCoolantC: number | null;
}

export interface TripRecord extends Omit<TripStats, 'instLh' | 'instL100'> {
  id: string;
  origin: DataOrigin;
  endedAt: number;
}

/**
 * Örnek akışından yolculuk istatistiği çıkarır. Zaman, örneklerin kendi
 * damgasından alınır (dt), kare sayısına bağlı değildir. Uzun boşluklar
 * (bağlantı kopması) entegre edilmez.
 */
export class TripComputer {
  private stats: TripStats;
  private lastT: number | null = null;

  constructor(private readonly estimator: FuelEstimator, private readonly origin: DataOrigin, startedAt: number) {
    this.stats = TripComputer.empty(startedAt);
  }

  static empty(startedAt: number): TripStats {
    return {
      startedAt, durationS: 0, movingS: 0, idleS: 0, distanceKm: 0, fuelL: 0, maxKmh: 0,
      avgKmh: null, avgL100: null, instLh: null, instL100: null, fuelMethod: 'none', maxCoolantC: null,
    };
  }

  push(s: TelemetrySample): TripStats {
    if (s.origin !== this.origin) throw new Error('Farklı kaynaktan örnek aynı yolculuğa karışamaz');
    const st = this.stats;
    const fuel = this.estimator.estimate(s);
    st.instLh = fuel.lh;
    st.instL100 = instantL100(fuel.lh, s.speedKmh);
    if (fuel.method !== 'none') st.fuelMethod = fuel.method;
    if (s.coolantC !== null) st.maxCoolantC = Math.max(st.maxCoolantC ?? s.coolantC, s.coolantC);

    if (this.lastT !== null) {
      const dt = (s.t - this.lastT) / 1000;
      if (dt > 0 && dt <= TRIP.maxGapS) {
        const v = s.speedKmh ?? 0;
        st.durationS += dt;
        st.distanceKm += (v * dt) / 3600;
        if (v >= TRIP.movingKmh) st.movingS += dt; else st.idleS += dt;
        if (fuel.lh !== null) st.fuelL += (fuel.lh * dt) / 3600;
      }
    }
    this.lastT = s.t;
    if (s.speedKmh !== null) st.maxKmh = Math.max(st.maxKmh, s.speedKmh);
    st.avgKmh = st.movingS > 0 ? (st.distanceKm / st.movingS) * 3600 : null;
    st.avgL100 = st.distanceKm >= 0.1 && st.fuelMethod !== 'none' ? (st.fuelL / st.distanceKm) * 100 : null;
    return { ...st };
  }

  current(): TripStats { return { ...this.stats }; }

  finish(endedAt: number): TripRecord | null {
    if (this.stats.distanceKm < TRIP.minDistanceKm) return null;
    const { instLh: _a, instL100: _b, ...rest } = this.stats;
    void _a; void _b;
    return { ...rest, id: `${this.origin}-${this.stats.startedAt}`, origin: this.origin, endedAt };
  }
}
