import { AssistantSheet } from './AssistantSheet';
import { h, icon, setAttr, setText } from './dom';
import { clock, dateLong } from './format';
import type { IconName } from './icons';
import type { ChangeKind, KabinApp } from './KabinApp';
import { appsScreen } from './screens/apps';
import { diagnosticsScreen } from './screens/diagnostics';
import { homeScreen } from './screens/home';
import { maintenanceScreen } from './screens/maintenance';
import { settingsScreen } from './screens/settings';
import { tripsScreen } from './screens/trips';
import type { Screen, ScreenFactory, ScreenId } from './screens/types';
import { vehicleScreen } from './screens/vehicle';
import { SimPanel } from './SimPanel';
import { syncStateText } from './syncText';
import { mountToasts } from './toast';

const NAV: ReadonlyArray<{ id: ScreenId; label: string; icon: IconName; make: ScreenFactory }> = [
  { id: 'home', label: 'Ana ekran', icon: 'home', make: homeScreen },
  { id: 'vehicle', label: 'Araç', icon: 'car', make: vehicleScreen },
  { id: 'trips', label: 'Yolculuk', icon: 'route', make: tripsScreen },
  { id: 'diagnostics', label: 'Arıza', icon: 'warn', make: diagnosticsScreen },
  { id: 'maintenance', label: 'Bakım', icon: 'wrench', make: maintenanceScreen },
  { id: 'apps', label: 'Uygulamalar', icon: 'grid', make: appsScreen },
  { id: 'settings', label: 'Ayarlar', icon: 'settings', make: settingsScreen },
];

/**
 * Ana yerleşim: solda (sürücü tarafı) gezinme rayı ve konuşma düğmesi,
 * üstte durum çubuğu, ortada etkin ekran. Türkiye'de araçlar soldan
 * direksiyonlu olduğu için sık kullanılanlar sürücüye yakın, solda.
 */
export class Shell {
  readonly root: HTMLElement;
  private readonly stage = h('main', { class: 'stage' });
  private readonly navButtons = new Map<ScreenId, HTMLButtonElement>();
  private readonly status = {
    title: h('div', { class: 'st-title' }),
    actions: h('div', { class: 'st-actions' }),
    clock: h('div', { class: 'st-clock' }),
    date: h('div', { class: 'st-date' }),
    origin: h('button', { class: 'pill origin', attrs: { type: 'button' } }),
    obd: h('span', { class: 'pill dot' }),
    cloud: h('button', { class: 'pill cloud', attrs: { type: 'button' } }, icon('cloud'), h('span', { class: 'cloud-dot' })),
    drive: h('span', { class: 'pill drive' }),
    alert: h('div', { class: 'alert-bar', attrs: { role: 'alert' } }),
  };
  private current: { id: ScreenId; screen: Screen } | null = null;
  readonly assistant: AssistantSheet;
  readonly simPanel: SimPanel;

  constructor(private readonly app: KabinApp, mount: HTMLElement) {
    this.root = mount;
    mount.className = 'kabin';
    const rail = h('nav', { class: 'rail', attrs: { 'aria-label': 'Ana gezinme' } });
    for (const n of NAV) {
      const b = h('button', { class: 'rail-btn', attrs: { type: 'button', 'aria-label': n.label }, on: { click: () => this.go(n.id) } },
        icon(n.icon), h('span', { text: n.label }));
      this.navButtons.set(n.id, b);
      rail.append(b);
    }
    this.assistant = new AssistantSheet(app, mount);
    rail.append(h('div', { class: 'rail-spacer' }), this.assistant.button);

    const s = this.status;
    s.origin.addEventListener('click', () => this.simPanel.toggle());
    s.cloud.addEventListener('click', () => this.go('settings'));
    const bar = h('header', { class: 'statusbar' },
      h('div', { class: 'st-left' }, s.title, s.actions), h('div', { class: 'st-center' }, s.clock, s.date), h('div', { class: 'st-right' }, s.cloud, s.drive, s.obd, s.origin));
    const toasts = h('div', { class: 'toasts', attrs: { 'aria-live': 'polite' } });
    mount.append(rail, bar, s.alert, this.stage, toasts);
    mountToasts(app, toasts);
    this.simPanel = new SimPanel(app, mount);

    app.navigateHook = (screen) => this.go(screen);
    app.changes.on((k) => this.onChange(k));
    setInterval(() => { this.updateClock(); this.applyTheme(); }, 15_000);
    this.applyTheme();
    this.updateClock();
    this.updateStatus();
  }

  go(id: ScreenId): void {
    if (this.current?.id === id) return;
    this.current?.screen.destroy();
    const def = NAV.find((n) => n.id === id) ?? NAV[0];
    const screen = def.make(this.app, this);
    this.stage.replaceChildren(screen.el);
    this.stage.scrollTop = 0; // önceki ekranın kaydırması taşınmasın
    this.current = { id: def.id, screen };
    for (const [nid, b] of this.navButtons) b.classList.toggle('active', nid === def.id);
    setText(this.status.title, def.label);
    this.status.actions.replaceChildren(...(screen.actions ? [screen.actions] : []));
    screen.update('status');
  }

  private onChange(k: ChangeKind): void {
    if (k === 'settings') this.applyTheme();
    if (k === 'status' || k === 'drive' || k === 'alert' || k === 'sync') this.updateStatus();
    this.current?.screen.update(k);
  }

  private applyTheme(): void {
    const theme = this.app.night ? 'night' : 'day';
    if (document.documentElement.dataset.theme !== theme) {
      document.documentElement.dataset.theme = theme;
      this.current?.screen.update('settings');
    }
    document.documentElement.classList.toggle('reduce-motion', this.app.settings.reduceMotion);
  }

  private updateClock(): void {
    const now = new Date();
    setText(this.status.clock, clock(now));
    setText(this.status.date, dateLong(now));
  }

  private updateStatus(): void {
    const { app, status: s } = this;
    setText(s.origin, app.origin === 'sim' ? 'SİMÜLASYON' : 'GERÇEK VERİ');
    setAttr(s.origin, 'data-origin', app.origin);
    const st = app.conn.state;
    setText(s.obd, st === 'connected' ? 'OBD' : st === 'connecting' ? 'OBD…' : 'OBD yok');
    setAttr(s.obd, 'data-state', st);
    setText(s.drive, app.driving ? 'SÜRÜŞ MODU' : 'PARK');
    setAttr(s.drive, 'data-driving', String(app.driving));
    document.documentElement.dataset.drive = app.driving ? 'driving' : 'parked';
    const sync = app.sync.status;
    setAttr(s.cloud, 'data-state', sync.state);
    setAttr(s.cloud, 'aria-label', `Sunucu: ${syncStateText(sync)}`);
    setAttr(s.cloud, 'title', `Sunucu: ${syncStateText(sync)}`);
    const top = app.alerts.find((a) => a.kind === 'critical') ?? app.alerts[0];
    setText(s.alert, top?.text ?? '');
    setAttr(s.alert, 'data-kind', top?.kind ?? 'none');
  }
}
