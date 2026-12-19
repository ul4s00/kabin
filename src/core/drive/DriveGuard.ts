import { DRIVE_GUARD } from '../config';
import { Emitter } from '../events';

export type DriveState = 'parked' | 'driving';

/**
 * Sürüş kilidi. Araç hareket hâlindeyken dikkat dağıtan şeyler (klavye,
 * uzun listeler, düzenleme modu) kapatılır. Gidip gelmeyi önlemek için
 * eşik ve bekleme süresi (histerezis) kullanılır. Hız bilinmiyorsa durum değişmez.
 */
export class DriveGuard {
  private st: DriveState = 'parked';
  private heldS = 0;
  readonly changes = new Emitter<DriveState>();

  get state(): DriveState { return this.st; }
  get driving(): boolean { return this.st === 'driving'; }

  update(speedKmh: number | null, dtS: number): DriveState {
    if (speedKmh === null) { this.heldS = 0; return this.st; }
    const wantsChange = this.st === 'parked' ? speedKmh >= DRIVE_GUARD.enterKmh : speedKmh < DRIVE_GUARD.exitKmh;
    if (!wantsChange) { this.heldS = 0; return this.st; }
    this.heldS += dtS;
    const hold = this.st === 'parked' ? DRIVE_GUARD.enterHoldS : DRIVE_GUARD.exitHoldS;
    if (this.heldS >= hold) {
      this.st = this.st === 'parked' ? 'driving' : 'parked';
      this.heldS = 0;
      this.changes.emit(this.st);
    }
    return this.st;
  }
}
