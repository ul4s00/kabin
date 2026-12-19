import { describe, expect, it } from 'vitest';
import { FuelEstimator, instantL100 } from '../src/core/fuel/FuelEstimator';
import { TripComputer } from '../src/core/trip/TripComputer';
import { TripStore } from '../src/core/trip/TripStore';
import { DriveGuard } from '../src/core/drive/DriveGuard';
import { MemoryStore, scoped } from '../src/core/store/kv';
import { dueInfo, MaintenanceBook } from '../src/core/maintenance/maintenance';
import { emptySensors, type TelemetrySample } from '../src/core/types';

const sample = (t: number, speedKmh: number, fuelRateLh: number | null = 6, origin: 'sim' | 'real' = 'sim'): TelemetrySample =>
  ({ ...emptySensors(), t, origin, speedKmh, fuelRateLh, rpm: 2000 });

describe('yolculuk bilgisayarı', () => {
  it('60 km/s ile 1 saat = 60 km, 6 L, 10 L/100', () => {
    const trip = new TripComputer(new FuelEstimator(), 'sim', 0);
    let st = trip.current();
    for (let i = 0; i <= 3600; i++) st = trip.push(sample(i * 1000, 60));
    expect(st.distanceKm).toBeCloseTo(60, 5);
    expect(st.fuelL).toBeCloseTo(6, 5);
    expect(st.avgL100).toBeCloseTo(10, 5);
    expect(st.avgKmh).toBeCloseTo(60, 5);
    expect(trip.finish(3_600_000)?.origin).toBe('sim');
  });
  it('bağlantı boşluğu entegre edilmez', () => {
    const trip = new TripComputer(new FuelEstimator(), 'sim', 0);
    trip.push(sample(0, 100));
    const st = trip.push(sample(60_000, 100)); // 60 sn boşluk
    expect(st.distanceKm).toBe(0);
  });
  it('gerçek ve sim örneği karışamaz', () => {
    const trip = new TripComputer(new FuelEstimator(), 'sim', 0);
    expect(() => trip.push(sample(0, 10, 1, 'real'))).toThrow();
  });
  it('çok kısa yolculuk kaydedilmez', () => {
    const trip = new TripComputer(new FuelEstimator(), 'sim', 0);
    trip.push(sample(0, 10)); trip.push(sample(1000, 10));
    expect(trip.finish(1000)).toBeNull();
  });
  it('yolculuk deposu kaynakları ayırır', () => {
    const store = new TripStore(new MemoryStore());
    const base = { startedAt: 0, durationS: 1, movingS: 1, idleS: 0, distanceKm: 1, fuelL: 0.1, maxKmh: 1, avgKmh: 1, avgL100: 10, fuelMethod: 'pid' as const, maxCoolantC: 90, endedAt: 1 };
    store.add({ ...base, id: 'a', origin: 'sim' });
    store.add({ ...base, id: 'b', origin: 'real' });
    expect(store.list('sim').map((t) => t.id)).toEqual(['a']);
    expect(store.list('real').map((t) => t.id)).toEqual(['b']);
  });
});

describe('yakıt tahmini', () => {
  it('PID öncelikli, yoksa MAF dizel modeli', () => {
    const f = new FuelEstimator();
    expect(f.estimate({ fuelRateLh: 4, mafGs: 30, engineLoadPct: 40, rpm: 2000 })).toEqual({ lh: 4, method: 'pid' });
    const maf = f.estimate({ fuelRateLh: null, mafGs: 25, engineLoadPct: 35, rpm: 2000 });
    expect(maf.method).toBe('maf-diesel');
    expect(maf.lh!).toBeGreaterThan(2);
    expect(maf.lh!).toBeLessThan(6);
    expect(f.estimate({ fuelRateLh: null, mafGs: null, engineLoadPct: null, rpm: null }).method).toBe('none');
  });
  it('kalibrasyon harmanlanır ve sınırlanır', () => {
    const f = new FuelEstimator();
    expect(f.calibrate(40, 44)).toBeCloseTo(1.05, 5);
    for (let i = 0; i < 20; i++) f.calibrate(10, 100);
    expect(f.calibration).toBe(1.6);
  });
  it('anlık L/100 düşük hızda yok', () => {
    expect(instantL100(3, 2)).toBeNull();
    expect(instantL100(6, 60)).toBeCloseTo(10);
  });
});

describe('sürüş kilidi', () => {
  it('histerezis ve bekleme süresi', () => {
    const g = new DriveGuard();
    expect(g.update(20, 1)).toBe('parked');
    expect(g.update(20, 1.1)).toBe('driving');
    expect(g.update(5, 5)).toBe('driving');   // 3 km/s altına inmedi
    expect(g.update(0, 2)).toBe('driving');
    expect(g.update(null, 5)).toBe('driving'); // hız bilinmiyor: değişmez
    expect(g.update(0, 3)).toBe('parked');
  });
});

describe('bakım', () => {
  const now = new Date('2026-12-19T12:00:00').getTime();
  it('km ve tarih durumları', () => {
    const base = { id: 'oil', title: 'Yağ', intervalKm: 15000, intervalMonths: 12 };
    expect(dueInfo({ ...base, lastKm: 100000, lastDate: '2026-06-01' }, 105000, now).state).toBe('ok');
    expect(dueInfo({ ...base, lastKm: 100000, lastDate: '2026-06-01' }, 114000, now).state).toBe('soon');
    expect(dueInfo({ ...base, lastKm: 100000, lastDate: '2025-11-01' }, 101000, now).state).toBe('due');
    expect(dueInfo({ ...base, lastKm: null, lastDate: null }, 101000, now).state).toBe('unknown');
  });
  it('kitap: kilometre sayacı ve kayıt ayrımı', () => {
    const kv = new MemoryStore();
    const sim = new MaintenanceBook(scoped(kv, 'sim'));
    const real = new MaintenanceBook(scoped(kv, 'real'));
    sim.setOdometer(120000);
    sim.addDistance(12.34);
    expect(sim.odometer()).toBeCloseTo(120012.3, 1);
    expect(real.odometer()).toBeNull();
    sim.markDone('oil', 120000, '2026-12-01');
    expect(sim.status(now).find((d) => d.item.id === 'oil')?.state).toBe('ok');
  });
});
