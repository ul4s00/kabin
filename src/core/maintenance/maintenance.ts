import type { KeyValueStore } from '../store/kv';

export interface MaintenanceItem {
  id: string;
  title: string;
  intervalKm: number | null;
  intervalMonths: number | null;
  lastKm: number | null;
  /** ISO tarih (YYYY-MM-DD) */
  lastDate: string | null;
  note?: string;
}

export type DueState = 'ok' | 'soon' | 'due' | 'unknown';

export interface DueInfo {
  item: MaintenanceItem;
  kmLeft: number | null;
  daysLeft: number | null;
  state: DueState;
}

export const SOON_KM = 1500;
export const SOON_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * Varsayılan bakım aralıkları. DİKKAT: Yaklaşık değerlerdir; aracın servis
 * kitapçığına göre ilk kurulumda doğrulanmalıdır.
 */
export function defaultMaintenance(): MaintenanceItem[] {
  const note = 'Aralığı servis kitapçığından doğrula';
  return [
    { id: 'oil', title: 'Motor yağı ve yağ filtresi', intervalKm: 15000, intervalMonths: 12, lastKm: null, lastDate: null, note },
    { id: 'fuel-filter', title: 'Mazot filtresi', intervalKm: 30000, intervalMonths: 24, lastKm: null, lastDate: null, note },
    { id: 'air-filter', title: 'Hava filtresi', intervalKm: 30000, intervalMonths: 24, lastKm: null, lastDate: null, note },
    { id: 'cabin-filter', title: 'Polen filtresi', intervalKm: 15000, intervalMonths: 12, lastKm: null, lastDate: null, note },
    { id: 'brake-fluid', title: 'Fren hidroliği', intervalKm: null, intervalMonths: 24, lastKm: null, lastDate: null, note },
    { id: 'timing-belt', title: 'Triger kayışı seti', intervalKm: 120000, intervalMonths: 72, lastKm: null, lastDate: null, note },
  ];
}

function addMonths(iso: string, months: number): number {
  const d = new Date(`${iso}T00:00:00`);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}

export function dueInfo(item: MaintenanceItem, odometerKm: number | null, now: number): DueInfo {
  const kmLeft = item.intervalKm !== null && item.lastKm !== null && odometerKm !== null
    ? item.lastKm + item.intervalKm - odometerKm : null;
  const daysLeft = item.intervalMonths !== null && item.lastDate !== null
    ? Math.floor((addMonths(item.lastDate, item.intervalMonths) - now) / DAY_MS) : null;

  let state: DueState = 'unknown';
  if (kmLeft !== null || daysLeft !== null) {
    const due = (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0);
    const soon = (kmLeft !== null && kmLeft <= SOON_KM) || (daysLeft !== null && daysLeft <= SOON_DAYS);
    state = due ? 'due' : soon ? 'soon' : 'ok';
  }
  return { item, kmLeft, daysLeft, state };
}

const RANK: Record<DueState, number> = { due: 0, soon: 1, ok: 2, unknown: 3 };

export class MaintenanceBook {
  constructor(private readonly kv: KeyValueStore) {}

  items(): MaintenanceItem[] { return this.kv.get('maintenance.items', defaultMaintenance()); }
  odometer(): number | null { return this.kv.get<number | null>('odometerKm', null); }
  setOdometer(km: number): void { this.kv.set('odometerKm', Math.max(0, Math.round(km))); }
  addDistance(km: number): void {
    const o = this.odometer();
    if (o !== null) this.kv.set('odometerKm', Math.round((o + km) * 10) / 10);
  }

  markDone(id: string, km: number | null, isoDate: string): void {
    this.kv.set('maintenance.items', this.items().map((it) => it.id === id ? { ...it, lastKm: km, lastDate: isoDate } : it));
  }

  status(now: number): DueInfo[] {
    const odo = this.odometer();
    return this.items().map((it) => dueInfo(it, odo, now)).sort((a, b) => RANK[a.state] - RANK[b.state]);
  }
}
