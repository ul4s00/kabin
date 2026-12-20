import { KNOWN_DTC_CODES } from '../core/dtc/dtcDb';
import { SCENARIOS, type ScenarioId } from '../core/sim/scenarios';
import { button, h, setText } from './dom';
import type { KabinApp } from './KabinApp';

/**
 * Simülasyon kontrol paneli (yalnızca sanal araç). Senaryo, zaman hızı,
 * kontak ve sanal arıza ekleme. Gerçek araçta bu panel görünmez.
 */
export class SimPanel {
  private readonly el: HTMLElement;
  private readonly fps = h('span', { class: 'sim-fps' });
  private frames = 0;
  private fpsStart = performance.now();

  constructor(private readonly app: KabinApp, host: HTMLElement) {
    const sim = app.sim;
    this.el = h('aside', { class: 'simpanel', attrs: { 'data-open': 'false', 'aria-label': 'Simülasyon paneli' } });
    host.append(this.el);
    if (!sim) return;

    const scenarioRow = h('div', { class: 'seg' });
    const renderScenarios = () => {
      scenarioRow.replaceChildren(...(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => {
        const b = button(SCENARIOS[id].label, () => { sim.setScenario(id); renderScenarios(); });
        b.classList.toggle('on', sim.scenario === id);
        return b;
      }));
    };
    renderScenarios();

    const speedRow = h('div', { class: 'seg' });
    const renderSpeed = () => {
      speedRow.replaceChildren(...[1, 5, 20].map((x) => {
        const b = button(`${x}×`, () => { sim.timeScale = x; renderSpeed(); });
        b.classList.toggle('on', sim.timeScale === x);
        return b;
      }));
    };
    renderSpeed();

    this.el.append(
      h('div', { class: 'sim-head' }, h('strong', { text: 'Simülasyon' }), this.fps, button('', () => this.toggle(false), { icon: 'close', cls: 'icon-btn', title: 'Kapat' })),
      h('p', { class: 'muted small', text: 'Donanım olmadan deneme içindir. Buradaki veriler gerçek araç kayıtlarına hiçbir zaman karışmaz.' }),
      h('h4', { text: 'Senaryo' }), scenarioRow,
      h('h4', { text: 'Zaman hızı' }), speedRow,
      h('h4', { text: 'Kontak' }),
      h('div', { class: 'seg' },
        button('Kontak kapat', () => { app.setIgnition(false); app.toast('Kontak kapandı, yolculuk kaydedildi.'); }),
        button('Kontak aç', () => app.setIgnition(true))),
      h('h4', { text: 'Sanal arıza' }),
      h('div', { class: 'seg' },
        button('Rastgele kod ekle', () => {
          const code = KNOWN_DTC_CODES[Math.floor(Math.random() * KNOWN_DTC_CODES.length)];
          sim.injectFault(code, Math.random() < 0.3);
          app.toast(`Sanal arıza eklendi: ${code}`);
        }),
        button('Sanal arızaları sıfırla', () => { sim.resetSimFaults(); app.toast('Sanal arızalar sıfırlandı.'); })),
    );
    const tick = (t: number) => {
      this.frames++;
      if (t - this.fpsStart > 1000) {
        setText(this.fps, `${Math.round((this.frames * 1000) / (t - this.fpsStart))} fps`);
        this.frames = 0; this.fpsStart = t;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    if (new URLSearchParams(location.search).has('sim')) this.toggle(true);
  }

  toggle(force?: boolean): void {
    if (!this.app.sim) return;
    const open = force ?? this.el.dataset.open !== 'true';
    this.el.dataset.open = String(open);
  }
}
