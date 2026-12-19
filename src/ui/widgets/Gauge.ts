export interface GaugeOptions {
  min: number;
  max: number;
  /** Bu değerden sonrası kırmızı bölge */
  redFrom?: number;
  label: string;
  unit: string;
  format: (v: number | null) => string;
}

export interface GaugeColors { track: string; value: string; red: string; text: string; muted: string }

const START = Math.PI * 0.75;
const SWEEP = Math.PI * 1.5;

/** Yay göstergesi. Yalnızca değer ya da boyut değişince yeniden çizer. */
export class Gauge {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private value: number | null = null;
  private shown = 0;
  private colors: GaugeColors;
  private w = 0;
  private dpr = 1;
  private raf = 0;
  private readonly ro: ResizeObserver;

  constructor(private readonly opts: GaugeOptions, colors: GaugeColors) {
    this.colors = colors;
    this.canvas.className = 'gauge';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas yok');
    this.ctx = ctx;
    this.ro = new ResizeObserver(() => {
      const r = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.w = Math.max(1, Math.round(Math.min(r.width, r.height)));
      this.canvas.width = this.canvas.height = Math.round(this.w * this.dpr);
      this.draw();
    });
    this.ro.observe(this.canvas);
  }

  setColors(c: GaugeColors): void { this.colors = c; this.draw(); }

  set(value: number | null): void {
    if (value === this.value) return;
    this.value = value;
    cancelAnimationFrame(this.raf);
    // Kısa yumuşatma: 5 Hz veri, 60 fps görüntü
    const animate = () => {
      const target = this.value ?? this.opts.min;
      this.shown += (target - this.shown) * 0.25;
      if (Math.abs(target - this.shown) < (this.opts.max - this.opts.min) * 0.002) this.shown = target;
      this.draw();
      if (this.shown !== target) this.raf = requestAnimationFrame(animate);
    };
    this.raf = requestAnimationFrame(animate);
  }

  destroy(): void { cancelAnimationFrame(this.raf); this.ro.disconnect(); }

  private draw(): void {
    const { ctx, w, opts, colors } = this;
    if (w <= 1) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, w);
    const c = w / 2, r = w * 0.42, lw = Math.max(6, w * 0.055);
    const angle = (v: number) => START + SWEEP * Math.min(1, Math.max(0, (v - opts.min) / (opts.max - opts.min)));
    ctx.lineCap = 'round';
    ctx.lineWidth = lw;
    ctx.strokeStyle = colors.track;
    ctx.beginPath(); ctx.arc(c, c, r, START, START + SWEEP); ctx.stroke();
    if (opts.redFrom !== undefined) {
      ctx.lineCap = 'butt';
      ctx.strokeStyle = colors.red;
      ctx.globalAlpha = 0.45;
      ctx.beginPath(); ctx.arc(c, c, r, angle(opts.redFrom), START + SWEEP); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineCap = 'round';
    }
    if (this.value !== null) {
      ctx.strokeStyle = opts.redFrom !== undefined && this.shown >= opts.redFrom ? colors.red : colors.value;
      ctx.beginPath(); ctx.arc(c, c, r, START, Math.max(START + 0.001, angle(this.shown))); ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.text;
    ctx.font = `600 ${Math.round(w * 0.2)}px system-ui, Roboto, sans-serif`;
    ctx.fillText(opts.format(this.value === null ? null : this.shown), c, c + w * 0.06);
    ctx.fillStyle = colors.muted;
    ctx.font = `500 ${Math.round(w * 0.07)}px system-ui, Roboto, sans-serif`;
    ctx.fillText(opts.unit, c, c + w * 0.2);
    ctx.fillText(opts.label, c, c + w * 0.4);
  }
}
