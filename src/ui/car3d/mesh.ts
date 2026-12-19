/**
 * Prosedürel, stilize kompakt crossover gövdesi (Juke oranlarından esinlenir,
 * herhangi bir resmi modelin kopyası değildir). Gövde, boy boyunca alınan
 * kesitlerden örülür; tekerlekler silindir, farlar disk.
 *
 * Koordinatlar metre: x = boy (ön +), y = yukarı (zemin 0), z = en.
 */
export type Vec3 = [number, number, number];
export type Material = 'body' | 'roof' | 'glass' | 'dark' | 'tire' | 'rim' | 'lamp' | 'tail';

export interface Face { pts: Vec3[]; mat: Material }

// [x, zBottom, yShoulder, zShoulder, yBelt, zBelt, yTop, zTop, yCenter]
type Key = [number, number, number, number, number, number, number, number, number];
const KEYS: Key[] = [
  [2.07, 0.66, 0.55, 0.70, 0.80, 0.62, 0.84, 0.50, 0.86],
  [1.90, 0.76, 0.58, 0.82, 0.88, 0.78, 0.93, 0.64, 0.96],
  [1.40, 0.80, 0.62, 0.88, 0.98, 0.84, 1.00, 0.70, 1.04],
  [0.85, 0.80, 0.62, 0.86, 1.04, 0.84, 1.07, 0.72, 1.09],
  [0.05, 0.80, 0.62, 0.86, 1.07, 0.83, 1.53, 0.58, 1.56],
  [-1.05, 0.80, 0.62, 0.86, 1.11, 0.82, 1.51, 0.56, 1.54],
  [-1.45, 0.80, 0.62, 0.88, 1.12, 0.82, 1.42, 0.55, 1.45],
  [-1.86, 0.78, 0.60, 0.84, 1.10, 0.78, 1.14, 0.62, 1.16],
  [-2.07, 0.70, 0.58, 0.74, 0.98, 0.66, 1.02, 0.56, 1.04],
];

export const WHEELS = { frontX: 1.28, rearX: -1.25, z: 0.76, radius: 0.335, width: 0.2 } as const;
const SILL_Y = 0.32;
const ARCH = { top: 0.74, halfLen: 0.43 } as const;

function interp(x: number): number[] {
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i], b = KEYS[i + 1];
    if (x <= a[0] && x >= b[0]) {
      const t = (a[0] - x) / (a[0] - b[0]);
      return a.map((v, k) => v + (b[k] - v) * t);
    }
  }
  return [...(x > 0 ? KEYS[0] : KEYS[KEYS.length - 1])];
}

function bottomY(x: number): number {
  let y = SILL_Y;
  for (const wx of [WHEELS.frontX, WHEELS.rearX]) {
    const d = Math.abs(x - wx) / ARCH.halfLen;
    if (d < 1) y = Math.max(y, SILL_Y + (ARCH.top - SILL_Y) * Math.sqrt(1 - d * d));
  }
  return y;
}

/** Kesit halkası: sağ taraf alttan tepeye, tepe merkezi, sonra sol taraf tepeden alta. */
function ring(x: number): Vec3[] {
  const [, zb, ym, zm, yBelt, zBelt, yTop, zTop, yCen] = interp(x);
  const yb = bottomY(x);
  const right: Vec3[] = [[x, yb, zb], [x, Math.max(ym, yb + 0.02), zm], [x, yBelt, zBelt], [x, yTop, zTop]];
  const left = right.map(([px, py, pz]) => [px, py, -pz] as Vec3).reverse();
  return [...right, [x, yCen, 0], ...left];
}

function stations(): number[] {
  const xs = new Set<number>(KEYS.map((k) => k[0]));
  for (let x = 2.07; x > -2.07; x -= 0.2) xs.add(Math.round(x * 100) / 100);
  for (const wx of [WHEELS.frontX, WHEELS.rearX]) for (const o of [-0.43, -0.3, -0.15, 0, 0.15, 0.3, 0.43]) xs.add(Math.round((wx + o) * 100) / 100);
  return Array.from(xs).sort((a, b) => b - a);
}

/** Bant (halkadaki kenar indeksi) ve segment orta noktasına göre malzeme. */
function material(band: number, xm: number): Material {
  const side = band === 2 || band === 5;   // omuz → tavan kenarı (yan cam bandı)
  const top = band === 3 || band === 4;    // tavan kenarı → merkez
  if (side && xm < 0.8 && xm > -1.84) return 'glass';
  if (top && xm < 0.84 && xm > 0.07) return 'glass';      // ön cam
  if (top && xm < -1.44 && xm > -1.85) return 'glass';    // arka cam
  if (top && xm <= 0.07 && xm >= -1.44) return 'roof';
  if (band === 0 || band === 6) return xm > 1.9 || xm < -1.95 ? 'dark' : 'body';
  return 'body';
}

function disc(cx: number, cy: number, cz: number, r: number, n: number, axis: 'x' | 'z'): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const u = Math.cos(a) * r, v = Math.sin(a) * r;
    pts.push(axis === 'z' ? [cx + u, cy + v, cz] : [cx, cy + v, cz + u]);
  }
  return pts;
}

function wheel(x: number, side: 1 | -1, faces: Face[]): void {
  const n = 14;
  const zOut = side * (WHEELS.z + WHEELS.width / 2);
  const zIn = side * (WHEELS.z - WHEELS.width / 2);
  const outer = disc(x, WHEELS.radius, zOut, WHEELS.radius, n, 'z');
  const inner = disc(x, WHEELS.radius, zIn, WHEELS.radius, n, 'z');
  const center: Vec3 = [x, WHEELS.radius, side * WHEELS.z];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push(orientOutward({ pts: [outer[i], outer[j], inner[j], inner[i]], mat: 'tire' }, center));
  }
  faces.push(orientOutward({ pts: outer, mat: 'tire' }, center));
  faces.push(orientOutward({ pts: disc(x, WHEELS.radius, zOut + side * 0.005, WHEELS.radius * 0.62, n, 'z'), mat: 'rim' }, center));
}

/** Yüzleri dışa bakacak şekilde (sağ el kuralı) yönlendirir. */
function orientOutward(f: Face, inside: Vec3): Face {
  const [a, b, c] = f.pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const cen = centroid(f.pts);
  const d = (cen[0] - inside[0]) * n[0] + (cen[1] - inside[1]) * n[1] + (cen[2] - inside[2]) * n[2];
  return d < 0 ? { ...f, pts: [...f.pts].reverse() } : f;
}

export function centroid(pts: Vec3[]): Vec3 {
  const c: Vec3 = [0, 0, 0];
  for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  return [c[0] / pts.length, c[1] / pts.length, c[2] / pts.length];
}

export function buildCarMesh(): Face[] {
  const xs = stations();
  const rings = xs.map(ring);
  const faces: Face[] = [];
  const m = rings[0].length;
  for (let i = 0; i < rings.length - 1; i++) {
    const r1 = rings[i], r2 = rings[i + 1];
    const xm = (xs[i] + xs[i + 1]) / 2;
    for (let k = 0; k < m - 1; k++) {
      faces.push(orientOutward({ pts: [r1[k], r1[k + 1], r2[k + 1], r2[k]], mat: material(k, xm) }, [xm, 0.75, 0]));
    }
    // alt kapak (sol alt → sağ alt)
    faces.push(orientOutward({ pts: [r1[m - 1], r1[0], r2[0], r2[m - 1]], mat: 'dark' }, [xm, 0.75, 0]));
  }
  faces.push(orientOutward({ pts: rings[0], mat: 'body' }, [0, 0.75, 0]));
  faces.push(orientOutward({ pts: rings[rings.length - 1], mat: 'body' }, [0, 0.75, 0]));

  // Farlar: yuvarlak ana farlar + üst ince lambalar; arka stoplar
  for (const s of [1, -1]) {
    faces.push(orientOutward({ pts: disc(2.075, 0.64, s * 0.46, 0.1, 10, 'x'), mat: 'lamp' }, [0, 0.64, s * 0.46]));
    faces.push(orientOutward({ pts: [[2.075, 0.79, s * 0.58], [2.075, 0.79, s * 0.36], [2.075, 0.75, s * 0.36], [2.075, 0.75, s * 0.58]], mat: 'lamp' }, [0, 0.77, 0]));
    faces.push(orientOutward({ pts: disc(-2.075, 0.9, s * 0.45, 0.085, 10, 'x'), mat: 'tail' }, [0, 0.9, s * 0.45]));
  }
  wheel(WHEELS.frontX, 1, faces); wheel(WHEELS.frontX, -1, faces);
  wheel(WHEELS.rearX, 1, faces); wheel(WHEELS.rearX, -1, faces);
  return faces;
}

/** 3B etiket bağlantı noktaları (sensörlerin araçtaki yaklaşık yerleri). */
export const ANCHORS = {
  engine: [1.55, 1.0, 0.18] as Vec3,
  battery: [1.7, 0.92, -0.5] as Vec3,
  turbo: [1.25, 0.7, 0.55] as Vec3,
  fuel: [-1.3, 1.02, -0.85] as Vec3,
} as const;
export type AnchorId = keyof typeof ANCHORS;
