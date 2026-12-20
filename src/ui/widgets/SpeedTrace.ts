import type { SpeedHistory } from '../../core/trip/SpeedHistory';
import { cssVar } from '../palette';

const MAX_DPR = 1.5;
const SCALE_STEP = 20;   // km/s; ölçek bu adımlarla büyür (zıplamasın)
const MIN_SCALE = 40;

/**
 * Son 60 sn hız izi: sade çizgi + hafif dolgu. Sürüşte dikkat dağıtmasın diye
 * eksen/ızgara yok; yalnızca yeni saniye eklenince ya da boyut/tema değişince,
 * görünürken çizer.
 */
export class SpeedTrace {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly ro: ResizeObserver;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private drawn = -1;
  private colors = { line: '', fill: '', base: '' };
  scale = MIN_SCALE;

  constructor(private readonly history: SpeedHistory) {
    this.canvas.className = 'trace-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas yok');
    this.ctx = ctx;
    this.readColors();
    this.ro = new ResizeObserver(() => {
      const r = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      this.w = Math.max(1, Math.round(r.width));
      this.h = Math.max(1, Math.round(r.height));
      this.canvas.width = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
      this.drawn = -1;
      this.update();
    });
    this.ro.observe(this.canvas);
  }

  readColors(): void {
    this.colors = { line: cssVar('--accent'), fill: cssVar('--accent'), base: cssVar('--line') };
    this.drawn = -1;
  }

  /** Gerekirse yeniden çizer (yeni veri, boyut ya da tema). */
  update(): void {
    if (this.drawn === this.history.version || this.w <= 1 || !this.canvas.isConnected || document.hidden) return;
    this.drawn = this.history.version;
    this.draw();
  }

  destroy(): void { this.ro.disconnect(); }

  private draw(): void {
    const { ctx, w, h, history: hist, colors } = this;
    const n = hist.seconds;
    this.scale = Math.max(MIN_SCALE, Math.ceil(hist.max() / SCALE_STEP) * SCALE_STEP);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pad = 2;
    const x = (i: number) => (i / (n - 1)) * w;
    const y = (v: number) => h - pad - (v / this.scale) * (h - pad * 2);

    ctx.strokeStyle = colors.base;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, h - 0.5); ctx.lineTo(w, h - 0.5); ctx.stroke();

    // Dolgu ve çizgi: veri olmayan saniyede kopar
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = colors.line;
    ctx.fillStyle = colors.fill;
    let start = -1;
    const flush = (end: number) => {
      if (start < 0) return;
      ctx.beginPath();
      ctx.moveTo(x(start), y(hist.at(start)));
      for (let i = start + 1; i <= end; i++) ctx.lineTo(x(i), y(hist.at(i)));
      ctx.stroke();
      ctx.lineTo(x(end), h); ctx.lineTo(x(start), h); ctx.closePath();
      ctx.globalAlpha = 0.12; ctx.fill(); ctx.globalAlpha = 1;
      start = -1;
    };
    for (let i = 0; i < n; i++) {
      if (isNaN(hist.at(i))) flush(i - 1);
      else if (start < 0) start = i;
    }
    flush(n - 1);
  }
}
