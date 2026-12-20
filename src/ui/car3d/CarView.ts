import { ANCHORS, buildCarMesh, centroid, type AnchorId, type Material, type Vec3 } from './mesh';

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

const LIGHT: Vec3 = normalize([-0.45, 0.8, -0.55]);
const PITCH_MIN = -0.05, PITCH_MAX = 0.6;
const YAW_HOME = -0.75, PITCH_HOME = 0.2;
const AUTO_SPEED = 0.18;     // rad/s
const IDLE_BEFORE_AUTO_MS = 4000;
/** Kendi kendine dönerken çizim en fazla ~30 Hz (yavaş dönüşte göz farkı yok, işlemci yarıya iner) */
const AUTO_FRAME_MS = 32;
const MAX_DPR = 1.5;
const CAM_DIST = 7.2;
const SHADES = 40;

// ---- Ağ bir kez düz dizilere çevrilir: her karede nesne oluşturulmaz ----
const MATS: readonly Material[] = ['body', 'glass', 'dark', 'clad', 'grille', 'tire', 'rim', 'lamp', 'tail'];
const MESH = buildCarMesh();
const FACE_COUNT = MESH.length;
const FACE_START = new Int32Array(FACE_COUNT + 1);
const FACE_MAT = new Uint8Array(FACE_COUNT);
const FACE_BIAS = new Float32Array(FACE_COUNT);
const FACE_NORMAL = new Float32Array(FACE_COUNT * 3);
const VERTS = (() => {
  let total = 0;
  MESH.forEach((f, i) => { FACE_START[i] = total; total += f.pts.length; });
  FACE_START[FACE_COUNT] = total;
  const v = new Float32Array(total * 3);
  MESH.forEach((f, i) => {
    f.pts.forEach((p, j) => v.set(p, (FACE_START[i] + j) * 3));
    FACE_MAT[i] = MATS.indexOf(f.mat);
    FACE_BIAS[i] = f.bias ?? 0;
    const [a, b, c] = f.pts;
    FACE_NORMAL.set(normalize(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])), i * 3);
  });
  return v;
})();
const VERT_COUNT = VERTS.length / 3;

function cross(u: Vec3, v: Vec3): Vec3 { return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }
function normalize(v: Vec3): Vec3 { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(rgb: readonly number[], k: number, add = 0): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x * k + add)));
  return `rgb(${c(rgb[0])},${c(rgb[1])},${c(rgb[2])})`;
}

/** Malzeme × ışık düzeyi renk tablosu (palet değişince bir kez kurulur). */
function buildShades(pal: CarPalette): string[][] {
  const paint = hexToRgb(pal.paint);
  const base: Record<Material, readonly number[]> = {
    body: paint, glass: [26, 34, 44], dark: [20, 22, 25], clad: [36, 38, 41], grille: [14, 15, 17],
    tire: [19, 19, 21], rim: [168, 174, 180], lamp: pal.lampOn ? [255, 238, 200] : [214, 222, 230], tail: [238, 42, 48],
  };
  return MATS.map((m) => {
    const out: string[] = [];
    for (let i = 0; i < SHADES; i++) {
      const l = i / (SHADES - 1);
      const glow = (m === 'lamp' && pal.lampOn) || m === 'tail';
      const k = glow ? 0.9 + 0.15 * l
        : m === 'glass' ? 0.5 + 1.0 * l * l
        : m === 'rim' ? 0.45 + 0.7 * l
        : 0.34 + 0.76 * l;
      const spec = m === 'body' ? Math.pow(l, 14) * 80 : m === 'glass' ? Math.pow(l, 8) * 60 : m === 'rim' ? Math.pow(l, 6) * 40 : m === 'tail' ? Math.pow(l, 6) * 50 : 0;
      out.push(shade(base[m], k, spec));
    }
    return out;
  });
}

/**
 * Canvas 2D ile basit 3B çizici: döndürme, perspektif, arka yüz ayıklama,
 * ressam algoritması ve düz gölgelendirme. WebGL gerektirmez; zayıf GPU'lu
 * kafa ünitelerinde de çalışır. Yalnızca görünür ve hareket varken çizer;
 * kare başına bellek ayırmaz (önceden ayrılmış dizilere yazar).
 */
export class CarView {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private yaw = YAW_HOME;
  private pitch = PITCH_HOME;
  private velocity = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private lastInteraction = 0;
  private raf = 0;
  private lastFrame = 0;
  private lastDraw = 0;
  private dirty = true;
  private labels: CarLabel[] = [];
  private palette: CarPalette;
  private shades: string[][];
  private shadow: { r: number; g: CanvasGradient } | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private readonly ro: ResizeObserver;
  // Kare tamponları
  private readonly sx = new Float32Array(VERT_COUNT);
  private readonly sy = new Float32Array(VERT_COUNT);
  private readonly sw = new Float32Array(VERT_COUNT);
  private readonly depth = new Float32Array(FACE_COUNT);
  private readonly color: string[] = new Array<string>(FACE_COUNT).fill('');
  private readonly order: number[] = [];
  private readonly byDepth = (a: number, b: number) => this.depth[b] - this.depth[a];
  autoRotate = true;
  showLabels: boolean;
  zoom: number;

  constructor(palette: CarPalette, opts: { labels?: boolean; zoom?: number; interactive?: boolean } = {}) {
    this.palette = palette;
    this.shades = buildShades(palette);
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

  setPalette(p: CarPalette): void { this.palette = p; this.shades = buildShades(p); this.dirty = true; }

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
    this.shadow = null;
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
    c.addEventListener('dblclick', () => { this.yaw = YAW_HOME; this.pitch = PITCH_HOME; this.velocity = 0; this.dirty = true; });
  }

  private loop(now: number): void {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - (this.lastFrame || now)) / 1000);
    this.lastFrame = now;
    if (document.hidden || !this.canvas.isConnected) return;

    let auto = false;
    if (!this.dragging && Math.abs(this.velocity) > 0.01) {
      this.yaw += this.velocity * dt;
      this.velocity *= Math.pow(0.04, dt);   // sürtünme
      this.dirty = true;
    } else if (!this.dragging && this.autoRotate && now - this.lastInteraction > IDLE_BEFORE_AUTO_MS) {
      this.yaw += AUTO_SPEED * dt;
      auto = true;
    }
    if (this.dirty || (auto && now - this.lastDraw >= AUTO_FRAME_MS)) {
      this.dirty = false;
      this.lastDraw = now;
      this.draw();
    }
  }

  /** Ölçek: aracın kartı dolduracağı büyüklük (px/m · uzaklık). */
  private focal(): number { return (Math.min(this.w - this.labelReserve(), this.h * 1.9) * 0.95 * this.zoom * CAM_DIST) / 4.6; }

  /** Etiket yazı boyu: drawLabels ve yer ayırma aynı ölçüyü kullanır. */
  private labelFontPx(): number { return Math.max(12, Math.round(Math.min(this.h * 0.034, this.w * 0.026))); }

  /**
   * Etiket sütunları için yatayda ayrılan toplam genişlik: araç iki sütunun
   * arasına sığacak kadar küçülür, burnu ya da arkası etiketlerin altında kalmaz.
   */
  private labelReserve(): number {
    if (!this.showLabels || this.labels.length === 0) return 0;
    const fontPx = this.labelFontPx();
    return Math.min(this.w * 0.4, 2 * fontPx * 6.4);
  }

  /** Tek nokta izdüşümü (etiketler ve gölge için; kare başına birkaç kez). */
  private project(p: Vec3, cy: number, sy: number, cp: number, sp: number): [number, number, number] {
    const x = p[0], y = p[1] - 0.72, z = p[2];   // araç merkezini 0,72 m yukarı al
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const yv = y * cp + z1 * sp, zv = -y * sp + z1 * cp;
    const w = zv + CAM_DIST, f = this.focal();
    return [this.w / 2 + (x1 * f) / w, this.h * 0.56 - (yv * f) / w, w];
  }

  private drawShadow(cy: number, sy: number, cp: number, sp: number): void {
    const { ctx } = this;
    const g = this.project([0, 0, 0], cy, sy, cp, sp);
    const r = this.w * 0.34 * this.zoom;
    if (!this.shadow || this.shadow.r !== r) {
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      grad.addColorStop(0, 'rgba(0,0,0,0.5)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      this.shadow = { r, g: grad };
    }
    ctx.save();
    ctx.translate(g[0], g[1]);
    // Gölge aracın boyuna göre uzar: yandan bakınca geniş, önden bakınca dar
    ctx.scale(0.62 + 0.38 * Math.abs(cy), 0.17 + this.pitch * 0.55);
    ctx.fillStyle = this.shadow.g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private draw(): void {
    const { ctx, sx, sy: syArr, sw, depth, color, order, shades } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.drawShadow(cy, sy, cp, sp);

    // Tüm köşeler: döndür + izdüşür
    const f = this.focal(), cx0 = this.w / 2, cy0 = this.h * 0.56;
    for (let i = 0, j = 0; i < VERT_COUNT; i++, j += 3) {
      const x = VERTS[j], y = VERTS[j + 1] - 0.72, z = VERTS[j + 2];
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const yv = y * cp + z1 * sp, zv = -y * sp + z1 * cp;
      const w = zv + CAM_DIST;
      sx[i] = cx0 + (x1 * f) / w;
      syArr[i] = cy0 - (yv * f) / w;
      sw[i] = w;
    }

    order.length = 0;
    const last = SHADES - 1;
    for (let fi = 0; fi < FACE_COUNT; fi++) {
      const s = FACE_START[fi], e = FACE_START[fi + 1];
      // Ekran uzayında arka yüz ayıklama. Kamera +z'ye bakar ve ekran y'si aşağıdır;
      // bu iki ayna etkisi sonucunda kameraya bakan (dışa dönük) yüzlerin alanı pozitif çıkar.
      let area = 0, d = 0;
      for (let i = s; i < e; i++) {
        const j = i + 1 < e ? i + 1 : s;
        area += sx[i] * syArr[j] - sx[j] * syArr[i];
        d += sw[i];
      }
      if (area <= 0) continue;
      depth[fi] = d / (e - s) - FACE_BIAS[fi];
      // Normal görüş uzayına (yalnızca döndürme)
      const nx = FACE_NORMAL[fi * 3], ny = FACE_NORMAL[fi * 3 + 1], nz = FACE_NORMAL[fi * 3 + 2];
      const n1x = nx * cy - nz * sy;
      const n1z = nx * sy + nz * cy;
      const nvy = ny * cp + n1z * sp, nvz = -ny * sp + n1z * cp;
      const key = Math.max(0, n1x * LIGHT[0] + nvy * LIGHT[1] + nvz * LIGHT[2]);
      const fill = Math.max(0, -nvz);   // kameradan gelen yumuşak dolgu ışığı
      const l = Math.min(1, key * 0.82 + fill * 0.22);
      color[fi] = shades[FACE_MAT[fi]][Math.round(l * last)];
      order.push(fi);
    }
    order.sort(this.byDepth);
    ctx.lineWidth = 0.6;
    ctx.lineJoin = 'round';
    for (let o = 0; o < order.length; o++) {
      const fi = order[o];
      const s = FACE_START[fi], e = FACE_START[fi + 1];
      ctx.beginPath();
      ctx.moveTo(sx[s], syArr[s]);
      for (let i = s + 1; i < e; i++) ctx.lineTo(sx[i], syArr[i]);
      ctx.closePath();
      ctx.fillStyle = color[fi];
      ctx.fill();
      ctx.strokeStyle = color[fi];   // komşu yüzler arasındaki ince boşlukları kapat
      ctx.stroke();
    }
    if (this.showLabels) this.drawLabels(cy, sy, cp, sp);
  }

  /**
   * Etiketler aracın iki yanında sütunlara dizilir: çakışmaz, tuvalden taşmaz.
   * Bağlantı çizgisi sensörün araçtaki noktasından etikete gider.
   */
  private drawLabels(cy: number, sy: number, cp: number, sp: number): void {
    const { ctx, palette: pal } = this;
    const fontPx = this.labelFontPx();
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
