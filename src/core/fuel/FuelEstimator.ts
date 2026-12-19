import { FUEL } from '../config';
import type { SensorValues } from '../types';

export type FuelMethod = 'pid' | 'maf-diesel' | 'none';

export interface FuelEstimate {
  lh: number | null;
  method: FuelMethod;
}

/**
 * Anlık yakıt tüketimi tahmini.
 *
 * 1) Araç PID 0x5E (motor yakıt debisi) veriyorsa onu kullanır.
 * 2) Yoksa dizel modeli: yakıt = hava kütlesi / hava-yakıt oranı. Dizelde
 *    oran sabit değildir (rölantide ~60:1, tam yükte ~19:1); yük ile değişir.
 *    Bu yaklaşık bir tahmindir, depo doldurmalarıyla kalibre edilir.
 */
export class FuelEstimator {
  constructor(private factor = 1) {}

  get calibration(): number { return this.factor; }

  estimate(s: Pick<SensorValues, 'fuelRateLh' | 'mafGs' | 'engineLoadPct' | 'rpm'>): FuelEstimate {
    if (s.fuelRateLh !== null && s.fuelRateLh >= 0) {
      return { lh: s.fuelRateLh * this.factor, method: 'pid' };
    }
    if (s.mafGs !== null && s.engineLoadPct !== null) {
      if (s.rpm !== null && s.rpm < 300) return { lh: 0, method: 'maf-diesel' }; // motor stop
      const load = Math.min(Math.max(s.engineLoadPct / 100, 0), 1);
      const afr = FUEL.afrIdle - (FUEL.afrIdle - FUEL.afrFullLoad) * load;
      const gramsPerS = s.mafGs / afr;
      return { lh: (gramsPerS * 3600 / FUEL.dieselDensityGL) * this.factor, method: 'maf-diesel' };
    }
    return { lh: null, method: 'none' };
  }

  /**
   * Depo doldurma ile kalibrasyon: son dolumdan beri tahmin edilen ve
   * pompadan alınan gerçek litre. Yeni katsayı eskisiyle harmanlanır ve sınırlanır.
   */
  calibrate(estimatedL: number, actualL: number): number {
    if (estimatedL <= 0 || actualL <= 0) return this.factor;
    const raw = this.factor * (actualL / estimatedL);
    const blended = this.factor + (raw - this.factor) * FUEL.calibrationBlend;
    this.factor = Math.min(Math.max(blended, FUEL.calibrationMin), FUEL.calibrationMax);
    return this.factor;
  }
}

/** L/saat ve hızdan anlık L/100 km. Çok düşük hızda anlamsız olduğu için null. */
export function instantL100(lh: number | null, speedKmh: number | null): number | null {
  if (lh === null || speedKmh === null || speedKmh < FUEL.instMinSpeedKmh) return null;
  return (lh / speedKmh) * 100;
}
