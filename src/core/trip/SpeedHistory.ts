/**
 * Son N saniyenin hız izi (1 sn'lik kovalar, halka tampon). Her örnekte yeni
 * nesne oluşturmaz. Veri gelmeyen saniyeler NaN olur (çizgi orada kopar).
 */
export class SpeedHistory {
  readonly seconds: number;
  private readonly buf: Float64Array;
  private head = -1;          // son kovanın indeksi
  private headSec = -1;       // son kovanın epoch saniyesi
  private sum = 0;
  private count = 0;
  /** Yeni kova eklendikçe artar; çizim yalnızca değişince yapılsın diye. */
  version = 0;

  constructor(seconds = 60) {
    this.seconds = seconds;
    this.buf = new Float64Array(seconds).fill(NaN);
  }

  push(tMs: number, speedKmh: number | null): void {
    const sec = Math.floor(tMs / 1000);
    if (this.headSec >= 0 && sec < this.headSec) return; // geriye giden zaman
    if (sec !== this.headSec) {
      this.closeBucket();
      const gap = this.headSec < 0 ? 1 : Math.min(this.seconds, sec - this.headSec);
      for (let i = 0; i < gap; i++) {
        this.head = (this.head + 1) % this.seconds;
        this.buf[this.head] = NaN;
      }
      this.headSec = sec;
      this.version++;
    }
    if (speedKmh !== null && isFinite(speedKmh)) { this.sum += speedKmh; this.count++; this.buf[this.head] = this.sum / this.count; }
  }

  private closeBucket(): void { this.sum = 0; this.count = 0; }

  clear(): void { this.buf.fill(NaN); this.head = -1; this.headSec = -1; this.closeBucket(); this.version++; }

  /** Eskiden yeniye i. değer (0 ≤ i < seconds). */
  at(i: number): number {
    if (this.head < 0) return NaN;
    return this.buf[(this.head + 1 + i) % this.seconds];
  }

  /** Penceredeki en yüksek değer (veri yoksa 0). */
  max(): number {
    let m = 0;
    for (let i = 0; i < this.seconds; i++) { const v = this.buf[i]; if (v > m) m = v; }
    return m;
  }

  /** Penceredeki ortalama (veri yoksa null). */
  mean(): number | null {
    let s = 0, n = 0;
    for (let i = 0; i < this.seconds; i++) { const v = this.buf[i]; if (!isNaN(v)) { s += v; n++; } }
    return n ? s / n : null;
  }
}
