import { SENSOR_KEYS, emptySensors } from '../core/types';
import type { VehicleSnapshot } from '../shared/api';
import { ServerClient } from '../sync/ServerClient';
import { SyncQueue } from '../sync/SyncQueue';
import { SyncService } from '../sync/SyncService';
import type { KabinApp } from './KabinApp';

/** Arıza kodları anlık duruma eklenirken en fazla bu sıklıkla okunur (OBD trafiği az kalsın). */
const DTC_REFRESH_MS = 5 * 60_000;

/** Uygulama durumundan sunucu eşitleme servisini kurar. */
export function createSync(app: KabinApp): SyncService {
  const client = new ServerClient({ baseUrl: () => app.settings.serverUrl || null, token: () => app.deviceToken() || null });
  let dtcs: string[] = [];
  let dtcAt = 0;
  const refreshDtcs = (now: number) => {
    if (now - dtcAt < DTC_REFRESH_MS || app.conn.state !== 'connected') return;
    dtcAt = now;
    void app.source.readDtcs().then((d) => { dtcs = [...d.stored, ...d.pending]; });
  };

  const snapshot = async (): Promise<VehicleSnapshot | null> => {
    const s = app.latest;
    if (!s) return null;
    refreshDtcs(Date.now());
    const sensors = emptySensors();
    for (const k of SENSOR_KEYS) sensors[k] = s[k];
    const t = app.tripStats;
    return {
      ...sensors,
      at: s.t,
      origin: app.origin,
      connected: app.conn.state === 'connected',
      ignitionOn: app.ignitionOn,
      odometerKm: app.book.odometer(),
      alerts: app.alerts.map((a) => ({ id: a.id, kind: a.kind, text: a.text })),
      dtcs: [...dtcs],
      trip: t ? { startedAt: t.startedAt, distanceKm: t.distanceKm, durationS: t.durationS, avgL100: t.avgL100 } : null,
    };
  };

  return new SyncService({
    client,
    queue: new SyncQueue(app.kv),
    kv: app.kv,
    now: () => Date.now(),
    online: () => app.bridge.online(),
    snapshot,
    maintenance: () => ({ origin: app.origin, odometerKm: app.book.odometer(), items: app.book.items() }),
    lastLocation: () => app.android?.lastLocation() ?? null,
    appVersion: __APP_VERSION__,
  });
}

/** Sunucu adresi + cihaz jetonu (yalnızca park hâlinde, ayarlardan). İlk kurulumda geçmiş de gönderilir. */
export function applyServerSettings(app: KabinApp, url: string, token: string): void {
  const first = !app.sync.configured;
  app.kv.set('device.token', token.trim());
  app.updateSettings({ serverUrl: url.trim().replace(/\/+$/, '') });
  if (first && app.sync.configured) app.sync.backfill(app.trips.list(app.origin));
  app.sync.configChanged();
}
