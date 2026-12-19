import { describe, expect, it } from 'vitest';
import { SimulatedSource } from '../src/core/sim/SimulatedSource';
import { FuelEstimator } from '../src/core/fuel/FuelEstimator';
import { TripComputer } from '../src/core/trip/TripComputer';
import type { TelemetrySample } from '../src/core/types';

function run(sim: SimulatedSource, seconds: number, dt = 0.2): TelemetrySample[] {
  sim.ignition(true);
  const out: TelemetrySample[] = [];
  for (let t = 0; t < seconds; t += dt) out.push(sim.step(dt));
  return out;
}

describe('simülasyon', () => {
  it('aynı tohum → aynı veri', () => {
    const a = run(new SimulatedSource({ seed: 5, now: () => 0 }), 60);
    const b = run(new SimulatedSource({ seed: 5, now: () => 0 }), 60);
    expect(a).toEqual(b);
  });
  it('hep sim etiketli ve fiziksel sınırlar içinde', () => {
    const s = run(new SimulatedSource({ scenario: 'mixed', now: () => 0 }), 900);
    for (const x of s) {
      expect(x.origin).toBe('sim');
      expect(x.rpm!).toBeGreaterThanOrEqual(0);
      expect(x.rpm!).toBeLessThanOrEqual(5000);
      expect(x.speedKmh!).toBeLessThan(140);
      expect(x.batteryV!).toBeGreaterThan(13);
      expect(x.fuelRateLh).toBeNull(); // K9K varsayımı: PID 5E yok
    }
  });
  it('otoyolda ~110 km/s ve 6. viteste makul devir', () => {
    const s = run(new SimulatedSource({ scenario: 'highway', now: () => 0 }), 120);
    const last = s[s.length - 1];
    expect(last.speedKmh!).toBeGreaterThan(100);
    expect(last.rpm!).toBeGreaterThan(1900);
    expect(last.rpm!).toBeLessThan(2700);
  });
  it('motor ısınır ve termostatta durur', () => {
    const s = run(new SimulatedSource({ scenario: 'city', now: () => 0 }), 1200);
    expect(s[0].coolantC!).toBeLessThan(20);
    const end = s[s.length - 1].coolantC!;
    expect(end).toBeGreaterThanOrEqual(86);
    expect(end).toBeLessThanOrEqual(92);
  });
  it('hararet senaryosu P0217 kaydeder', async () => {
    const sim = new SimulatedSource({ scenario: 'overheat', now: () => 0 });
    const s = run(sim, 1800);
    expect(s[s.length - 1].coolantC!).toBeGreaterThan(110);
    expect((await sim.readDtcs()).stored).toContain('P0217');
  });
  it('otoyolda gerçekçi tüketim (MAF tahmini ve gerçek model 3–8 L/100 km)', () => {
    for (const pid of [false, true]) {
      const sim = new SimulatedSource({ scenario: 'highway', supportsFuelRatePid: pid, now: () => 0 });
      const trip = new TripComputer(new FuelEstimator(), 'sim', 0);
      let st = trip.current();
      for (const x of run(sim, 600)) st = trip.push(x);
      expect(st.fuelMethod).toBe(pid ? 'pid' : 'maf-diesel');
      expect(st.avgL100!).toBeGreaterThan(3);
      expect(st.avgL100!).toBeLessThan(8);
    }
  });
});
