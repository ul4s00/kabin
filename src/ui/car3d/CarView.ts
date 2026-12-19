import { ANCHORS, buildCarMesh, centroid, type AnchorId, type Face, type Material, type Vec3 } from './mesh';

export interface CarLabel { id: AnchorId; title: string; value: string; state: 'ok' | 'warn' | 'critical' | 'off' }

export interface CarPalette {
  paint: string;
  bg: string;
  text: string;
  muted: string;
  line: string;
  ok: string;
  warn: string;
  critical: string;
  lampOn: boolean;
}

interface Projected { pts: number[]; depth: number; color: string }

const MESH: Face[] = buildCarMesh();
const LIGHT: Vec3 = normalize([-0.45, 0.8, -0.55]);
const PITCH_MIN = -0.05, PITCH_MAX = 0.6;
const AUTO_SPEED = 0.18;     // rad/s
const IDLE_BEFORE_AUTO_MS = 4000;
const MAX_DPR = 1.5;

function normalize(v: Vec3): Vec3 { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(rgb: [number, number, number], k: number, add = 0): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x * k + add)));
  return `rgb(${c(rgb[0])},${c(rgb[1])},${c(rgb[2])})`;
}

/**
 * Canvas 2D ile basit 3B çizici: döndürme, perspektif, arka yüz ayıklama,
 * ressam algoritması ve düz gölgelendirme. WebGL gerektirmez; zayıf GPU'lu
 * kafa ünitelerinde de çalışır. Yalnızca görünür ve hareket varken çizer.
 */
export class CarView {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private yaw = -0.75;
  private pitch = 0.22;
  private velocity = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private lastInteraction = 0;
  private raf = 0;
  private lastFrame = 0;
  private dirty = true;
  private labels: CarLabel[] = [];
  private palette: CarPalette;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private readonly ro: ResizeObserver;
  autoRotate = true;
  showLabels: boolean;
  zoom: number;

  constructor(palette: CarPalette, opts: { labels?: boolean; zoom?: number; interactive?: boolean } = {}) {
    this.palette = palette;
    this.showLabels = opts.labels ?? false;
    this.zoom = opts.zoom ?? 1;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'car3d';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D desteklenmiyor');
    this.ctx = ctx;
    if (opts.interactive !== false) this.bindPointer();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  setPalette(p: CarPalette): void { this.palette = p; this.dirty = true; }

  setLabels(labels: CarLabel[]): void {
    const changed = JSON.stringify(labels) !== JSON.stringify(this.labels);
    this.labels = labels;
    if (changed) this.dirty = true;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.dirty = true;
  }

  private bindPointer(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY; this.velocity = 0;
      this.lastInteraction = performance.now();
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.yaw += dx * 0.012;
      this.velocity = dx * 0.012 * 60;
      this.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, this.pitch + dy * 0.006));
      this.lastInteraction = performance.now();
      this.dirty = true;
    });
    const end = () => { this.dragging = false; this.lastInteraction = performance.now(); };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('dblclick', () => { this.yaw = -0.75; this.pitch = 0.22; this.velocity = 0; this.dirty = true; });
  }

  private loop(now: number): void {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - (this.lastFrame || now)) / 1000);
    this.lastFrame = now;
    if (document.hidden || !this.canvas.isConnected) return;

    if (!this.dragging && Math.abs(this.velocity) > 0.01) {
      this.yaw += this.velocity * dt;
      this.velocity *= Math.pow(0.04, dt);   // sürtünme
      this.dirty = true;
    } else if (!this.dragging && this.autoRotate && now - this.lastInteraction > IDLE_BEFORE_AUTO_MS) {
      this.yaw += AUTO_SPEED * dt;
      this.dirty = true;
    }
    if (this.dirty) { this.dirty = false; this.draw(); }
  }

  /** Görüş uzayına döndürme: önce yaw (y ekseni), sonra pitch (yukarıdan bakış). */
  private rotate(p: Vec3, cy: number, sy: number, cp: number, sp: number): Vec3 {
    const x = p[0], y = p[1] - 0.72, z = p[2];   // araç merkezini 0,72 m yukarı al
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    return [x1, y * cp + z1 * sp, -y * sp + z1 * cp];
  }

  private project(p: Vec3, cy: number, sy: number, cp: number, sp: number): [number, number, number] {
    const [x, y, z] = this.rotate(p, cy, sy, cp, sp);
    const dist = 7.2;
    const f = (Math.min(this.w, this.h * 1.9) * 0.95 * this.zoom * dist) / 4.6;
    const w = z + dist;
    return [this.w / 2 + (x * f) / w, this.h * 0.56 - (y * f) / w, w];
  }

  private draw(): void {
    const { ctx, palette: pal } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);

    // Zemin gölgesi
    const g = this.project([0, 0, 0], cy, sy, cp, sp);
    ctx.save();
    ctx.translate(g[0], g[1]);
    ctx.scale(1, 0.18 + this.pitch * 0.55);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, this.w * 0.33 * this.zoom);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, this.w * 0.33 * this.zoom, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    const paint = hexToRgb(pal.paint);
    const base: Record<Material, [number, number, number]> = {
      body: paint, roof: [28, 30, 33], glass: [24, 32, 40], dark: [22, 24, 26],
      tire: [20, 20, 22], rim: [150, 156, 162], lamp: pal.lampOn ? [255, 236, 190] : [205, 214, 222], tail: [170, 30, 30],
    };
    const out: Projected[] = [];
    for (const f of MESH) {
      const pts: number[] = [];
      let depth = 0;
      for (const p of f.pts) {
        const q = this.project(p, cy, sy, cp, sp);
        pts.push(q[0], q[1]);
        depth += q[2];
      }
      // Ekran uzayında arka yüz ayıklama. Kamera +z'ye bakar ve ekran y'si aşağıdır;
      // bu iki ayna etkisi sonucunda kameraya bakan (dışa dönük) yüzlerin alanı pozitif çıkar.
      let area = 0;
      for (let i = 0, n = pts.length; i < n; i += 2) {
        const j = (i + 2) % n;
        area += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
      }
      if (area <= 0) continue;
      const n = this.normal(f.pts, cy, sy, cp, sp);
      const lambert = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const glow = (f.mat === 'lamp' && pal.lampOn) || f.mat === 'tail';
      const k = glow ? 1 : f.mat === 'glass' ? 0.55 + 0.9 * lambert * lambert : 0.38 + 0.72 * lambert;
      const spec = f.mat === 'body' || f.mat === 'glass' ? Math.pow(lambert, 12) * 70 : 0;
      out.push({ pts, depth: depth / f.pts.length, color: shade(base[f.mat], k, spec) });
    }
    out.sort((a, b) => b.depth - a.depth);
    for (const p of out) {
      ctx.beginPath();
      ctx.moveTo(p.pts[0], p.pts[1]);
      for (let i = 2; i < p.pts.length; i += 2) ctx.lineTo(p.pts[i], p.pts[i + 1]);
      ctx.closePath();
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.strokeStyle = p.color;   // komşu yüzler arasındaki ince boşlukları kapat
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    if (this.showLabels) this.drawLabels(cy, sy, cp, sp);
  }

  private normal(pts: Vec3[], cy: number, sy: number, cp: number, sp: number): Vec3 {
    const a = this.rotate(pts[0], cy, sy, cp, sp), b = this.rotate(pts[1], cy, sy, cp, sp), c = this.rotate(pts[2], cy, sy, cp, sp);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return normalize([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  }

  /**
   * Etiketler aracın iki yanında sütunlara dizilir: çakışmaz, tuvalden taşmaz.
   * Bağlantı çizgisi sensörün araçtaki noktasından etikete gider.
   */
  private drawLabels(cy: number, sy: number, cp: number, sp: number): void {
    const { ctx, palette: pal } = this;
    const fontPx = Math.max(12, Math.round(Math.min(this.h * 0.034, this.w * 0.026)));
    const boxH = Math.round(fontPx * 2.5);
    const gap = Math.round(fontPx * 0.6);
    const margin = Math.round(fontPx * 0.9);
    const center = this.project(centroid(Object.values(ANCHORS)), cy, sy, cp, sp);
    const placed = this.labels.map((l) => ({ l, a: this.project(ANCHORS[l.id], cy, sy, cp, sp) }));
    const sides: Record<'left' | 'right', typeof placed> = { left: [], right: [] };
    for (const p of placed) sides[p.a[0] < center[0] ? 'left' : 'right'].push(p);
    // Bir tarafta çok fazla etiket birikirse en içtekini karşıya taşı
    while (Math.abs(sides.left.length - sides.right.length) > 2) {
      const from = sides.left.length > sides.right.length ? sides.left : sides.right;
      const to = from === sides.left ? sides.right : sides.left;
      from.sort((p, q) => Math.abs(p.a[0] - center[0]) - Math.abs(q.a[0] - center[0]));
      to.push(from.shift()!);
    }
    ctx.font = `600 ${fontPx}px system-ui, Roboto, sans-serif`;
    const boxW = Math.round(Math.max(...this.labels.map((l) => ctx.measureText(l.value).width), fontPx * 5) + fontPx * 1.6);
    for (const side of ['left', 'right'] as const) {
      const list = sides[side].sort((p, q) => p.a[1] - q.a[1]);
      const total = list.length * boxH + (list.length - 1) * gap;
      let y = Math.max(margin, Math.min(this.h - margin - total, list.length ? list[0].a[1] - boxH : margin));
      const bx = side === 'left' ? margin : this.w - margin - boxW;
      for (const { l, a } of list) {
        const color = l.state === 'ok' ? pal.ok : l.state === 'warn' ? pal.warn : l.state === 'critical' ? pal.critical : pal.muted;
        const ly = y + boxH / 2;
        const edge = side === 'left' ? bx + boxW : bx;
        ctx.strokeStyle = pal.line; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(edge + (side === 'left' ? 10 : -10), ly); ctx.lineTo(edge, ly); ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(a[0], a[1], 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pal.bg;
        ctx.globalAlpha = 0.92;
        ctx.beginPath(); roundRect(ctx, bx, y, boxW, boxH, 8); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.fillRect(bx, y + 6, 3, boxH - 12);
        ctx.font = `500 ${Math.round(fontPx * 0.78)}px system-ui, Roboto, sans-serif`;
        ctx.fillStyle = pal.muted;
        ctx.fillText(l.title, bx + fontPx * 0.8, y + boxH * 0.4);
        ctx.font = `600 ${fontPx}px system-ui, Roboto, sans-serif`;
        ctx.fillStyle = pal.text;
        ctx.fillText(l.value, bx + fontPx * 0.8, y + boxH * 0.82);
        y += boxH + gap;
      }
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
