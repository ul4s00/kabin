/**
 * `?demo` için örnek veriler: sunucu olmadan tasarım incelemesi. Zamanlar
 * açılış anına göre üretilir. Bu veriler hiçbir yere gönderilmez.
 */
import type {
  AssistantRequest, AssistantResponse, DeviceInfo, MaintenanceState, ParkLocation, RelayAccepted, RelayRequest,
  RelayStatus, VehicleSnapshot,
} from '../../src/shared/api';
import type { TripRecord } from '../../src/core/trip/TripComputer';
import type { DataOrigin } from '../../src/core/types';
import type { Fetched } from './api';
import type { Backend } from './backend';
import type { LatLon } from './geo';

const MIN = 60_000;
const DAY = 86_400_000;

/** Örnek telefon konumu (park yerinin ~350 m kuzeybatısı). */
export const DEMO_PHONE_POSITION: LatLon = { lat: 40.99145, lon: 29.02418 };

function isoDaysAgo(now: number, days: number): string {
  return new Date(now - days * DAY).toISOString().slice(0, 10);
}

function snapshot(origin: DataOrigin, now: number): VehicleSnapshot {
  const base = {
    speedKmh: null, rpm: null, intakeC: null, engineLoadPct: null, throttlePct: null,
    mafGs: null, mapKpa: null, fuelRateLh: null,
  };
  if (origin === 'real') {
    return {
      ...base, at: now - 23 * MIN, origin, connected: false, ignitionOn: false,
      coolantC: 47, batteryV: 12.46, odometerKm: 98_420,
      alerts: [{ id: 'cabin-filter', kind: 'warn', text: 'Polen filtresinin değişim zamanı geçti' }],
      dtcs: ['P0299'], trip: null,
    };
  }
  return {
    ...base, at: now - 40_000, origin, connected: true, ignitionOn: true,
    speedKmh: 62, rpm: 1850, coolantC: 88, batteryV: 14.12, odometerKm: 41_250,
    alerts: [], dtcs: [],
    trip: { startedAt: now - 27 * MIN, distanceKm: 18.4, durationS: 27 * 60, avgL100: 5.3 },
  };
}

function trips(origin: DataOrigin, now: number): TripRecord[] {
  const l100 = [5.1, 4.6, 6.8, 5.4, 4.9, 7.3, 5.0, 4.4, 5.8, 6.1, 4.7, 5.2, 4.8, 6.4, 5.6, 4.5, 5.9, 5.3];
  const km = [12.4, 38.2, 6.1, 15.8, 22.0, 4.3, 18.9, 61.5, 9.7, 7.2, 44.1, 13.3, 25.6, 5.8, 16.2, 72.4, 8.8, 19.5];
  const out: TripRecord[] = [];
  let t = now - 3 * 3_600_000;
  l100.forEach((avg, i) => {
    const distanceKm = km[i] ?? 10;
    const avgKmh = distanceKm > 30 ? 74 : distanceKm > 12 ? 41 : 27;
    const durationS = Math.round((distanceKm / avgKmh) * 3600 * 1.12);
    const startedAt = t - durationS * 1000;
    out.push({
      id: `${origin}-${startedAt}`, origin, startedAt, endedAt: t, durationS,
      movingS: Math.round(durationS / 1.12), idleS: durationS - Math.round(durationS / 1.12),
      distanceKm, fuelL: (distanceKm * avg) / 100, maxKmh: Math.round(avgKmh * 1.7), avgKmh,
      avgL100: i === 9 ? null : avg, fuelMethod: i === 9 ? 'none' : 'maf-diesel', maxCoolantC: 92,
    });
    t = startedAt - (i % 3 === 0 ? 14 : 5) * 3_600_000;
  });
  return out;
}

function maintenance(origin: DataOrigin, now: number): MaintenanceState {
  const odo = origin === 'real' ? 98_420 : 41_250;
  return {
    origin, odometerKm: odo, updatedAt: now - 2 * DAY,
    items: [
      { id: 'oil', title: 'Motor yağı ve yağ filtresi', intervalKm: 15000, intervalMonths: 12, lastKm: odo - 14_100, lastDate: isoDaysAgo(now, 290) },
      { id: 'fuel-filter', title: 'Mazot filtresi', intervalKm: 30000, intervalMonths: 24, lastKm: odo - 14_100, lastDate: isoDaysAgo(now, 290) },
      { id: 'air-filter', title: 'Hava filtresi', intervalKm: 30000, intervalMonths: 24, lastKm: odo - 14_100, lastDate: isoDaysAgo(now, 290) },
      { id: 'cabin-filter', title: 'Polen filtresi', intervalKm: 15000, intervalMonths: 12, lastKm: odo - 15_600, lastDate: isoDaysAgo(now, 380) },
      { id: 'brake-fluid', title: 'Fren hidroliği', intervalKm: null, intervalMonths: 24, lastKm: null, lastDate: isoDaysAgo(now, 520) },
      { id: 'timing-belt', title: 'Triger kayışı seti', intervalKm: 120000, intervalMonths: 72, lastKm: null, lastDate: null, note: 'Son değişim bilinmiyor' },
    ],
  };
}

function parks(now: number): ParkLocation[] {
  return [
    { lat: 40.98862, lon: 29.02705, accuracyM: 8, at: now - 23 * MIN, source: 'headunit' },
    { lat: 41.00121, lon: 29.03874, accuracyM: 12, at: now - 1 * DAY - 5 * 3_600_000, source: 'shortcut' },
    { lat: 40.99044, lon: 29.02281, accuracyM: 25, at: now - 2 * DAY - 2 * 3_600_000, source: 'phone' },
    { lat: 41.04318, lon: 29.00927, accuracyM: 10, at: now - 4 * DAY, source: 'headunit' },
    { lat: 40.98862, lon: 29.02705, accuracyM: 9, at: now - 5 * DAY - 3 * 3_600_000, source: 'shortcut' },
  ];
}

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Örnek modda yapay zekâ yerine konuşan hazır yanıtlar (hiçbir yere gönderilmez). */
const DEMO_ANSWERS: ReadonlyArray<[RegExp, string]> = [
  [/uzun yol|yola çık|tatil/i, 'Yola çıkmadan lastik basınçlarını, motor yağı ve soğutma suyu seviyesini kontrol et. K9K motorda ilk birkaç dakika yüksek devirden kaçınmak turboyu korur; iki saatte bir mola ver.'],
  [/turbo|P0299/i, 'P0299 turbo basıncının düşük kaldığını söylüyor. K9K motorda sık görülen olası nedenler turbo hortumunda kaçak, EGR ya da turbo aktüatörü. Sürüşte güç kaybı varsa yakında bir servise göstermekte fayda var.'],
  [/hararet|ısın|sıcaklık/i, 'Gösterge kırmızıya yaklaşırsa güvenli bir yerde dur, motoru rölantide birkaç dakika soğumaya bırak ve kapat. Soğutma suyunu motor sıcakken açma; sorun tekrarlarsa servise danış.'],
  [/yakıt|tüketim|mazot|tasarruf/i, 'Dizel Juke için 90-100 km/s sabit hız ve erken vites büyütme en verimlisi. Lastik basıncı düşükse tüketim belirgin artar.'],
];
const DEMO_FALLBACK = 'Bu, örnek modda hazır bir yanıt. Sunucuya bağlandığında soruların aracın son verileriyle birlikte yapay zekâya gider ve kısa bir yanıt gelir.';
const DEMO_DELIVER_MS = 1600;

export class DemoBackend implements Backend {
  readonly demo = true;
  private readonly now = Date.now();
  private readonly parkList = parks(this.now);

  private wrap<T>(data: T): Promise<Fetched<T>> {
    return delay(120).then(() => ({ data, fetchedAt: Date.now(), offline: false }));
  }

  me(): Promise<DeviceInfo> {
    return delay(300).then(() => ({ id: 'demo', name: 'iPhone (örnek)', kind: 'phone' as const, createdAt: new Date(this.now - 30 * DAY).toISOString() }));
  }
  snapshot(origin: DataOrigin) { return this.wrap<VehicleSnapshot | null>(snapshot(origin, this.now)); }
  trips(origin: DataOrigin, limit: number) { return this.wrap(trips(origin, this.now).slice(0, limit)); }
  maintenance(origin: DataOrigin) { return this.wrap<MaintenanceState | null>(maintenance(origin, this.now)); }
  park() { return this.wrap<ParkLocation | null>(this.parkList[0] ?? null); }
  parkHistory(limit: number) { return this.wrap(this.parkList.slice(0, limit)); }
  async postPark(p: ParkLocation): Promise<void> {
    await delay(400);
    this.parkList.unshift(p);
  }

  private relays = new Map<number, number>();

  async ask(req: AssistantRequest): Promise<AssistantResponse> {
    await delay(900);
    const hit = DEMO_ANSWERS.find(([re]) => re.test(req.utterance));
    const res: AssistantResponse = { text: hit ? hit[1] : DEMO_FALLBACK, provider: 'demo' };
    if (req.origin) res.context = { origin: req.origin, snapshotAt: snapshot(req.origin, this.now).at };
    return res;
  }

  async relay(_req: RelayRequest): Promise<RelayAccepted> {
    await delay(300);
    const id = this.relays.size + 1;
    this.relays.set(id, Date.now());
    return { id, expiresAt: Date.now() + 120_000 };
  }

  async relayStatus(id: number): Promise<RelayStatus> {
    await delay(120);
    const at = this.relays.get(id) ?? Date.now();
    const delivered = Date.now() - at >= DEMO_DELIVER_MS;
    return { id, deliveredAt: delivered ? at + DEMO_DELIVER_MS : null, expiresAt: at + 120_000 };
  }
}
