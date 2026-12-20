/**
 * Prosedürel kompakt crossover gövdesi: 2014 Juke'un karakteristik oranları ve
 * hatlarından esinlenir (ölçüler: boy 4,14 m, en 1,77 m, yükseklik 1,57 m,
 * dingil mesafesi 2,53 m). Gövde, boy boyunca alınan kesit halkalarından örülür.
 *
 * Halka (sağ taraf alttan tepeye, sonra tavan merkezi, sonra sol taraf):
 *   P0 marşpiyel / çamurluk kemeri kenarı   P1 plastik kaplama üst kenarı
 *   P2 omuz (çamurluk kabarıklığı)          P3 bel çizgisi (cam altı) / kaput-çamurluk kenarı
 *   P4 tavan kenarı (cam üstü) / far tepesi P5 tavan rayı iç kenarı / kaput oluğu
 *   C  merkez
 * Karakteristik ayrıntılar: kabarık çamurluklar (özellikle arka), kalın plastik
 * kemer ve marşpiyel kaplaması, kaputun iki yanında yükselen çamurluk sırtları ve
 * üstlerinde ince lambalar, tamponda büyük yuvarlak farlar, yüksek ve arkaya doğru
 * yükselen bel çizgisi, inen coupe tavan, köşeyi saran bumerang stoplar.
 *
 * Koordinatlar metre: x = boy (ön +), y = yukarı (zemin 0), z = en.
 */
export type Vec3 = [number, number, number];
export type Material = 'body' | 'glass' | 'dark' | 'clad' | 'grille' | 'tire' | 'rim' | 'lamp' | 'tail';

/** bias: ressam sıralamasında bu kadar (m) öne alınır; yüzeye yapışık çıkartmalar (far, ızgara, jant) için. */
export interface Face { pts: Vec3[]; mat: Material; bias?: number }

// [x, y0, z0, y1, z1, y2, z2, y3, z3, y4, z4, y5, z5, yC]
type Key = [number, number, number, number, number, number, number, number, number, number, number, number, number, number];
const KEYS: Key[] = [
  [2.07, 0.40, 0.52, 0.50, 0.62, 0.70, 0.66, 0.86, 0.63, 0.90, 0.54, 0.91, 0.40, 0.91],
  [2.01, 0.36, 0.64, 0.47, 0.74, 0.73, 0.78, 0.93, 0.74, 0.97, 0.64, 0.94, 0.48, 0.94],
  [1.90, 0.34, 0.72, 0.48, 0.82, 0.76, 0.85, 0.97, 0.80, 1.00, 0.68, 0.95, 0.52, 0.96],
  [1.55, 0.34, 0.76, 0.48, 0.83, 0.78, 0.85, 1.00, 0.81, 1.02, 0.69, 0.98, 0.54, 1.00],
  [1.10, 0.33, 0.78, 0.48, 0.83, 0.79, 0.84, 1.01, 0.81, 1.03, 0.70, 1.01, 0.56, 1.03],
  [0.88, 0.33, 0.78, 0.48, 0.83, 0.79, 0.84, 1.05, 0.81, 1.05, 0.72, 1.05, 0.60, 1.06],
  [0.50, 0.33, 0.78, 0.48, 0.83, 0.79, 0.84, 1.08, 0.81, 1.29, 0.70, 1.30, 0.60, 1.31],
  [0.12, 0.33, 0.78, 0.48, 0.83, 0.79, 0.84, 1.11, 0.80, 1.50, 0.66, 1.53, 0.56, 1.545],
  [-0.40, 0.33, 0.78, 0.48, 0.83, 0.80, 0.84, 1.14, 0.80, 1.51, 0.65, 1.545, 0.55, 1.565],
  [-1.00, 0.33, 0.78, 0.48, 0.84, 0.81, 0.85, 1.17, 0.80, 1.45, 0.63, 1.485, 0.53, 1.505],
  [-1.45, 0.335, 0.77, 0.47, 0.84, 0.84, 0.85, 1.20, 0.79, 1.36, 0.62, 1.39, 0.52, 1.405],
  [-1.68, 0.33, 0.75, 0.48, 0.83, 0.86, 0.84, 1.19, 0.77, 1.28, 0.61, 1.30, 0.51, 1.31],
  [-1.90, 0.36, 0.70, 0.49, 0.79, 0.86, 0.80, 1.12, 0.72, 1.14, 0.62, 1.15, 0.50, 1.16],
  [-2.07, 0.42, 0.54, 0.52, 0.64, 0.84, 0.68, 1.06, 0.64, 1.09, 0.54, 1.10, 0.40, 1.10],
];

export const WHEELS = { frontX: 1.28, rearX: -1.25, z: 0.755, radius: 0.33, width: 0.21 } as const;
const SILL_Y = 0.33;
/** Büyük tekerlek kemerleri: lastiğin üstünde belirgin boşluk */
const ARCH = { top: 0.77, halfLen: 0.47, lip: 0.075 } as const;
/** Çamurluk kabarıklığı (m, yana): arka daha dolgun */
const FLARE = { front: 0.045, rear: 0.07, spread: 0.5 } as const;

/** Malzeme sınırları (x, m) — istasyon olarak da eklenir ki sınırlar keskin olsun. */
const X = {
  drlFront: 2.02, drlBack: 1.66,
  cowl: 0.88, wsTop: 0.12,
  glassFront: 0.84, glassBack: -1.45,
  bPillarFront: -0.3, bPillarBack: -0.42,
  roofEnd: -1.68, rearGlassEnd: -1.9,
  tailStart: -1.74,
} as const;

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

/** Kemer yüksekliği: tekerlek merkezlerinde eliptik açıklık. */
function archY(x: number): number {
  let y = 0;
  for (const wx of [WHEELS.frontX, WHEELS.rearX]) {
    const d = Math.abs(x - wx) / ARCH.halfLen;
    if (d < 1) y = Math.max(y, ARCH.top * Math.sqrt(1 - d * d));
  }
  return y;
}

function flare(x: number): number {
  const f = (wx: number, amp: number) => amp * Math.exp(-(((x - wx) / FLARE.spread) ** 2));
  return f(WHEELS.frontX, FLARE.front) + f(WHEELS.rearX, FLARE.rear);
}

/** Kesit halkası: sağ P0..P5, merkez, sol P5..P0. */
function ring(x: number): Vec3[] {
  const k = interp(x);
  const fl = flare(x);
  const y0 = Math.max(k[1], archY(x));
  const archT = Math.min(1, Math.max(0, (y0 - SILL_Y) / (ARCH.top - SILL_Y)));
  const y1 = Math.max(k[3], y0 + ARCH.lip);
  const y2 = Math.max(k[5], y1 + 0.04);
  const z1 = k[4] + fl;
  const z0 = k[2] + (z1 - 0.012 - k[2]) * archT;   // kemer kenarı dışa doğru kıvrılır
  const right: Vec3[] = [
    [x, y0, z0], [x, y1, z1], [x, y2, k[6] + fl * 0.85],
    [x, k[7], k[8]], [x, k[9], k[10]], [x, k[11], k[12]],
  ];
  const left = right.map(([px, py, pz]) => [px, py, -pz] as Vec3).reverse();
  return [...right, [x, k[13], 0], ...left];
}

function stations(): number[] {
  const xs = new Set<number>(KEYS.map((k) => k[0]));
  for (const v of Object.values(X)) xs.add(v);
  for (const wx of [WHEELS.frontX, WHEELS.rearX]) {
    for (const o of [-0.62, -0.47, -0.4, -0.3, -0.16, 0, 0.16, 0.3, 0.4, 0.47, 0.62]) xs.add(Math.round((wx + o) * 100) / 100);
  }
  return Array.from(xs).filter((x) => x <= 2.07 && x >= -2.07).sort((a, b) => b - a);
}

/** Bant (0 = P0→P1 … 5 = P5→merkez; iki taraf simetrik) ve segment orta noktasına göre malzeme. */
function material(band: number, xm: number): Material {
  switch (band) {
    case 0: return 'clad';
    case 2: return xm < X.tailStart ? 'tail' : 'body';
    case 3:
      if (xm > X.drlBack && xm < X.drlFront) return 'lamp';   // çamurluk sırtındaki ince lamba
      if (xm < X.bPillarFront && xm > X.bPillarBack) return 'dark';
      if (xm < X.glassFront && xm > X.glassBack) return 'glass';
      return 'body';
    case 5:
      if (xm < X.cowl && xm > X.wsTop) return 'glass';
      if (xm < X.roofEnd && xm > X.rearGlassEnd) return 'glass';
      return 'body';
    default: return 'body';
  }
}

/** x sabit düzlemde (ön/arka yüz) çokgen: [y, z] çiftlerinden. */
function plateX(x: number, yz: ReadonlyArray<readonly [number, number]>, mirror = 1): Vec3[] {
  return yz.map(([y, z]) => [x, y, z * mirror] as Vec3);
}

function discX(cx: number, cy: number, cz: number, r: number, n: number): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx, cy + Math.sin(a) * r, cz + Math.cos(a) * r]);
  }
  return pts;
}

function discZ(cx: number, cy: number, cz: number, r: number, n: number): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz]);
  }
  return pts;
}

function wheel(x: number, side: 1 | -1, faces: Face[]): void {
  const n = 14;
  const R = WHEELS.radius;
  const zOut = side * (WHEELS.z + WHEELS.width / 2);
  const zIn = side * (WHEELS.z - WHEELS.width / 2);
  const outer = discZ(x, R, zOut, R, n);
  const inner = discZ(x, R, zIn, R, n);
  const center: Vec3 = [x, R, side * WHEELS.z];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push(orientOutward({ pts: [outer[i], outer[j], inner[j], inner[i]], mat: 'tire' }, center));
  }
  faces.push(orientOutward({ pts: outer, mat: 'tire' }, center));
  // Jant: 5 kollu; kollar arası koyu boşluklar, ortada göbek
  const zr = zOut + side * 0.004;
  faces.push(orientOutward({ pts: discZ(x, R, zr, R * 0.7, n), mat: 'rim', bias: 0.03 }, center));
  for (let s = 0; s < 5; s++) {
    const a0 = (s / 5) * Math.PI * 2 + 0.2, a1 = a0 + 0.78;
    const r1 = R * 0.2, r2 = R * 0.6;
    const pt = (a: number, r: number): Vec3 => [x + Math.cos(a) * r, R + Math.sin(a) * r, zr];
    faces.push(orientOutward({ pts: [pt(a0, r1), pt(a1, r1), pt(a1, r2), pt((a0 + a1) / 2, r2 * 1.03), pt(a0, r2)], mat: 'tire', bias: 0.06 }, center));
  }
  faces.push(orientOutward({ pts: discZ(x, R, zr, R * 0.13, 8), mat: 'dark', bias: 0.08 }, center));
}

/** Tekerlek yuvası: kemerin içinden görünen koyu iç yüzey. */
function wheelWell(wx: number, side: 1 | -1, faces: Face[]): void {
  const z = side * 0.58;
  const pts: Vec3[] = [[wx + ARCH.halfLen, SILL_Y, z]];
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * Math.PI;
    pts.push([wx + Math.cos(a) * ARCH.halfLen, Math.max(SILL_Y, Math.sin(a) * ARCH.top), z]);
  }
  pts.push([wx - ARCH.halfLen, SILL_Y, z]);
  faces.push(orientOutward({ pts, mat: 'dark' }, [wx, 0.5, 0]));
}

/** Yan ayna: bel çizgisine oturan küçük kutu (arka yüzü ayna camı). */
function mirror(side: 1 | -1, faces: Face[]): void {
  const x0 = 0.66, x1 = 0.8, y0 = 1.05, y1 = 1.15, zi = side * 0.8, zo = side * 0.97, zt = zo - side * 0.03;
  const c: Vec3 = [(x0 + x1) / 2, (y0 + y1) / 2, (zi + zo) / 2];
  const quads: Vec3[][] = [
    [[x0, y0, zi], [x0, y1, zi], [x0, y1, zo], [x0, y0, zo]],
    [[x1, y0 + 0.02, zi], [x1, y1 - 0.02, zi], [x1, y1 - 0.02, zt], [x1, y0 + 0.02, zt]],
    [[x0, y1, zi], [x1, y1 - 0.02, zi], [x1, y1 - 0.02, zt], [x0, y1, zo]],
    [[x0, y0, zi], [x1, y0 + 0.02, zi], [x1, y0 + 0.02, zt], [x0, y0, zo]],
    [[x0, y0, zo], [x0, y1, zo], [x1, y1 - 0.02, zt], [x1, y0 + 0.02, zt]],
  ];
  quads.forEach((pts, i) => faces.push(orientOutward({ pts, mat: i === 0 ? 'dark' : 'body' }, c)));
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
  const half = (m - 1) / 2;   // merkez indeksi
  for (let i = 0; i < rings.length - 1; i++) {
    const r1 = rings[i], r2 = rings[i + 1];
    const xm = (xs[i] + xs[i + 1]) / 2;
    for (let k = 0; k < m - 1; k++) {
      const band = k < half ? k : m - 2 - k;
      faces.push(orientOutward({ pts: [r1[k], r1[k + 1], r2[k + 1], r2[k]], mat: material(band, xm) }, [xm, 0.75, 0]));
    }
    // alt kapak (sol alt → sağ alt)
    faces.push(orientOutward({ pts: [r1[m - 1], r1[0], r2[0], r2[m - 1]], mat: 'dark' }, [xm, 0.75, 0]));
  }
  const front = xs[0], rear = xs[xs.length - 1];
  faces.push(orientOutward({ pts: rings[0], mat: 'body' }, [0, 0.75, 0]));
  faces.push(orientOutward({ pts: rings[rings.length - 1], mat: 'body' }, [0, 0.75, 0]));

  // Ön yüz: ortada altıgen ızgara, altta geniş hava girişi, köşelerde büyük yuvarlak farlar
  const fx = front + 0.004;
  const inFront: Vec3 = [0, 0.65, 0];
  faces.push(orientOutward({ pts: plateX(fx, [[0.8, -0.24], [0.8, 0.24], [0.71, 0.3], [0.6, 0.2], [0.6, -0.2], [0.71, -0.3]]), mat: 'grille', bias: 0.03 }, inFront));
  faces.push(orientOutward({ pts: plateX(fx, [[0.56, -0.4], [0.56, 0.4], [0.47, 0.34], [0.44, 0], [0.47, -0.34]]), mat: 'grille', bias: 0.03 }, inFront));
  for (const s of [1, -1] as const) {
    faces.push(orientOutward({ pts: discX(fx, 0.665, s * 0.455, 0.15, 14), mat: 'grille', bias: 0.03 }, inFront));
    faces.push(orientOutward({ pts: discX(fx, 0.665, s * 0.455, 0.118, 14), mat: 'lamp', bias: 0.06 }, inFront));
  }

  // Arka yüz: köşeyi saran bumerang stopların iç kolu + plaka yuvası
  const rx = rear - 0.004;
  const inRear: Vec3 = [0, 0.8, 0];
  const TAIL: ReadonlyArray<readonly [number, number]> = [[1.04, 0.63], [1.02, 0.36], [0.98, 0.31], [0.95, 0.37], [0.97, 0.53], [0.84, 0.66]];
  const TAIL_C = [0.97, 0.5] as const;
  const bezel = TAIL.map(([y, z]) => [TAIL_C[0] + (y - TAIL_C[0]) * 1.25, TAIL_C[1] + (z - TAIL_C[1]) * 1.12] as const);
  for (const s of [1, -1] as const) {
    faces.push(orientOutward({ pts: plateX(rx, bezel, s), mat: 'grille', bias: 0.02 }, inRear));
    faces.push(orientOutward({ pts: plateX(rx, TAIL, s), mat: 'tail', bias: 0.04 }, inRear));
  }
  faces.push(orientOutward({ pts: plateX(rx, [[0.86, -0.25], [0.86, 0.25], [0.74, 0.25], [0.74, -0.25]]), mat: 'dark', bias: 0.03 }, inRear));

  for (const s of [1, -1] as const) {
    wheelWell(WHEELS.frontX, s, faces); wheelWell(WHEELS.rearX, s, faces);
    wheel(WHEELS.frontX, s, faces); wheel(WHEELS.rearX, s, faces);
    mirror(s, faces);
  }
  return faces;
}

/** 3B etiket bağlantı noktaları (sensörlerin araçtaki yaklaşık yerleri). */
export const ANCHORS = {
  engine: [1.55, 1.0, 0.18] as Vec3,
  battery: [1.7, 0.95, -0.5] as Vec3,
  turbo: [1.25, 0.7, 0.6] as Vec3,
  fuel: [-1.3, 1.02, -0.86] as Vec3,
} as const;
export type AnchorId = keyof typeof ANCHORS;
