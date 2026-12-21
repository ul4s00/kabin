/** Uygulama kabuğu: üst durum çubuğu, ekran alanı, alt sekme çubuğu, veri yenileme. */
import { ApiClient } from './api';
import { ApiBackend, clearBackendCache, type Backend } from './backend';
import { isTab, TABS, type Ctx, type PhonePos, type TabId } from './context';
import { DEMO_PHONE_POSITION, DemoBackend } from './demo';
import { relativeTime, hhmm } from './format';
import { icon } from './icons';
import { locatePhone, locationGranted } from './location';
import { isPaired, loadPrefs, savePrefs, type Prefs } from './prefs';
import { emptyState, freshness, loadAll, type AppState } from './state';
import type { StringStore } from './storage';
import { badge, dot, h } from './ui';
import { renderStatus } from './screens/status';
import { renderPark } from './screens/park';
import { renderTrips } from './screens/trips';
import { renderMaintenance } from './screens/maintenance';
import { renderSettings } from './screens/settings';
import { renderAssistant } from './screens/assistant';

const REFRESH_MS = 60_000;
const TICK_MS = 30_000;
const RENDER: Record<TabId, (ctx: Ctx) => HTMLElement> = {
  status: renderStatus, park: renderPark, assistant: renderAssistant, trips: renderTrips, maintenance: renderMaintenance, settings: renderSettings,
};

export class App implements Ctx {
  state: AppState = emptyState();
  prefs: Prefs;
  backend: Backend;
  phonePos: PhonePos | null = null;
  now = Date.now();
  private tab: TabId = 'status';
  private readonly view = h('main', { class: 'view', attrs: { id: 'view' } });
  private readonly fresh = h('div', { class: 'fresh' });
  private readonly chips = h('div', { class: 'chips' });
  private readonly refreshBtn: HTMLButtonElement;
  private readonly tabButtons = new Map<TabId, HTMLButtonElement>();
  private loadSeq = 0;

  constructor(root: HTMLElement, private readonly store: StringStore, readonly demo: boolean, originOverride: Prefs['origin'] | null) {
    this.prefs = loadPrefs(store);
    if (originOverride) this.prefs = { ...this.prefs, origin: originOverride };
    this.backend = this.makeBackend();
    this.refreshBtn = h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Yenile' }, on: { click: () => void this.refresh() } }, icon('refresh'));
    const top = h('div', { class: 'topbar' }, this.fresh, this.refreshBtn);
    const nav = h('nav', { class: 'tabbar', attrs: { 'aria-label': 'Bölümler' } });
    for (const t of TABS) {
      const b = h('button', { class: 'tab', attrs: { type: 'button', 'aria-label': t.label }, on: { click: () => this.go(t.id) } },
        icon(t.icon), h('span', { text: t.label }));
      this.tabButtons.set(t.id, b);
      nav.append(b);
    }
    root.append(h('div', { class: 'app' }, top, this.view, nav));

    const fromHash = location.hash.replace(/^#\/?/, '');
    this.tab = isTab(fromHash) ? fromHash : (!demo && !isPaired(this.prefs) ? 'settings' : 'status');
    if (demo) this.phonePos = { ...DEMO_PHONE_POSITION, accuracyM: 12, at: Date.now() };
    window.addEventListener('hashchange', () => {
      const id = location.hash.replace(/^#\/?/, '');
      if (isTab(id) && id !== this.tab) this.show(id);
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void this.refresh(); });
    setInterval(() => { if (document.visibilityState === 'visible') void this.refresh(); }, REFRESH_MS);
    setInterval(() => { if (document.visibilityState === 'visible') this.softRender(); }, TICK_MS);
    this.show(this.tab);
    void this.refresh();
  }

  private makeBackend(): Backend {
    if (this.demo) return new DemoBackend();
    return new ApiBackend(new ApiClient({
      baseUrl: this.prefs.baseUrl, token: this.prefs.token, store: this.store,
      onUnauthorized: () => { this.state.unauthorized = true; },
    }));
  }

  go(tab: TabId): void {
    if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
    this.show(tab);
  }

  private show(tab: TabId): void {
    this.tab = tab;
    for (const [id, b] of this.tabButtons) {
      b.classList.toggle('active', id === tab);
      if (id === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
    this.rerender(true);
    if (tab === 'park' && !this.phonePos && !this.demo) {
      // İzin daha önce verildiyse uzaklığı sormadan göster.
      void locationGranted().then((ok) => ok ? this.locate().then(() => this.softRender()) : undefined).catch(() => undefined);
    }
  }

  rerender(enter = false): void {
    this.now = Date.now();
    const el = RENDER[this.tab](this);
    if (enter) el.classList.add('enter');
    this.view.replaceChildren(el);
    el.querySelector('.page-head')?.prepend(this.chips);
    this.renderTop();
  }

  /** Kullanıcı bir alana yazarken ekranı yeniden kurma (odak ve imleç kaybolmasın). */
  private softRender(): void {
    const a = document.activeElement;
    if (a instanceof HTMLInputElement && this.view.contains(a)) this.renderTop();
    else this.rerender();
  }

  private renderTop(): void {
    const { fetchedAt, offline } = freshness(this.state);
    let tone: 'ok' | 'warn' | 'muted' = 'muted';
    let text = 'Eşleştirilmedi';
    if (this.state.loading && fetchedAt === null) text = 'Yükleniyor…';
    else if (offline && fetchedAt !== null) { tone = 'warn'; text = `Çevrimdışı · son güncelleme ${hhmm(fetchedAt)}`; }
    else if (fetchedAt !== null) { tone = 'ok'; text = `Güncellendi · ${relativeTime(fetchedAt, this.now)}`; }
    else if (this.demo || isPaired(this.prefs)) text = this.state.loadedOnce ? 'Sunucuya ulaşılamadı' : 'Yükleniyor…';
    this.fresh.replaceChildren(dot(tone), h('span', { text }));
    this.fresh.classList.toggle('offline', tone === 'warn');
    const chips: HTMLElement[] = [];
    if (this.demo) chips.push(badge('ÖRNEK VERİ', 'info'));
    if (this.state.origin === 'sim' && this.tab !== 'park' && this.tab !== 'settings') chips.push(badge('SİMÜLASYON', 'warn'));
    this.chips.replaceChildren(...chips);
    this.refreshBtn.classList.toggle('spin', this.state.loading);
  }

  async refresh(): Promise<void> {
    if (!this.demo && !isPaired(this.prefs)) { this.rerender(); return; }
    const seq = ++this.loadSeq;
    this.state.loading = true;
    this.renderTop();
    const next = await loadAll(this.backend, this.prefs.origin);
    if (seq !== this.loadSeq) return;
    this.state = { ...next, loading: false, loadedOnce: true };
    if (next.unauthorized && this.tab !== 'settings') this.go('settings');
    else this.softRender();
  }

  updatePrefs(p: Partial<Prefs>): void {
    const serverChanged = (p.baseUrl !== undefined && p.baseUrl !== this.prefs.baseUrl) || (p.token !== undefined && p.token !== this.prefs.token);
    this.prefs = { ...this.prefs, ...p };
    if (!this.demo) savePrefs(this.store, this.prefs);
    if (serverChanged) { clearBackendCache(this.store); this.state = emptyState(); }
    this.backend = this.makeBackend();
    void this.refresh();
  }

  async locate(): Promise<PhonePos> {
    const pos = this.demo ? { ...DEMO_PHONE_POSITION, accuracyM: 12, at: Date.now() } : await locatePhone();
    this.phonePos = pos;
    return pos;
  }

  logout(): void {
    clearBackendCache(this.store);
    this.updatePrefs({ token: '', deviceName: null });
    this.state = emptyState();
    this.rerender();
  }
}
