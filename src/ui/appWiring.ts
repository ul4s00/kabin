import { RelayPoller } from '../sync/RelayPoller';
import { ServerClient } from '../sync/ServerClient';
import type { KabinApp } from './KabinApp';

const relays = new WeakMap<KabinApp, RelayPoller>();
/** iPhone'dan gelen "ünitede seslendir" iletileri (AssistantSheet okur ve gösterir). */
export function relayOf(app: KabinApp): RelayPoller | null { return relays.get(app) ?? null; }

/**
 * Uygulama olaylarını eşitlemeye ve yerel (Android) olaylara bağlar:
 * yolculuk bitti → gönder, uyarı değişti → anlık durum, ağ geldi → yeniden dene,
 * kontak / gece sinyali → uygulama durumu, yeni sürüm → park hâlinde kibar bildirim.
 */
export function wireApp(app: KabinApp): void {
  const { sync } = app;
  sync.changes.on(() => app.changes.emit('sync'));
  app.finishedTrips.on((rec) => sync.tripFinished(rec));
  app.changes.on((k) => {
    if (k === 'alert') sync.notifyAlertsChanged();
    if (k === 'drive') announceUpdate(app);
  });
  sync.updates.on((u) => { app.availableUpdate = u; announceUpdate(app); });
  window.addEventListener('online', () => sync.configChanged());

  const relay = new RelayPoller({
    client: new ServerClient({ baseUrl: () => app.settings.serverUrl || null, token: () => app.deviceToken() || null }),
    kv: app.kv, now: () => Date.now(), online: () => app.bridge.online(), active: () => app.ignitionOn,
  });
  relays.set(app, relay);
  app.changes.on((k) => { if (k === 'settings') relay.reset(); });
  relay.start();

  const a = app.android;
  if (!a) return;
  a.on('ignition', ({ on }) => app.setIgnition(on));
  a.on('night', ({ on }) => { app.nativeNight = on; app.changes.emit('settings'); });
  a.on('network', ({ online }) => { if (online) sync.configChanged(); app.changes.emit('sync'); });
}

/** Sürüşte bildirim gösterilmez; araç durunca bir kez söylenir. */
function announceUpdate(app: KabinApp): void {
  const u = app.availableUpdate;
  if (!u || app.driving || app.kv.get<string | null>('update.announced', null) === u.version) return;
  app.kv.set('update.announced', u.version);
  app.toast(`Yeni Kabin sürümü hazır (${u.version}). Araç park hâlindeyken güncellenebilir.`);
}
