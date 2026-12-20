import type { KabinApp } from './KabinApp';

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
