import { FUEL, SIM, VEHICLE } from '../config';
import { Emitter } from '../events';
import type { TelemetrySource } from '../telemetry/source';
import type { ConnectionStatus, SensorKey, TelemetrySample, Unsubscribe } from '../types';
import { createRng } from './random';
import { SCENARIOS, type ScenarioId } from './scenarios';

const G = 9.81;
const AIR_DENSITY = 1.2;
const ATMOSPHERE_KPA = 101;
const KMH = 3.6;

export interface SimOptions {
  seed?: number;
  scenario?: ScenarioId;
  /** 2014 K9K büyük ihtimalle PID 5E vermez; varsayılan olarak kapalı. */
  supportsFuelRatePid?: boolean;
  /** Gerçek zamanlı çalışmada zaman hızlandırma. */
  timeScale?: number;
  now?: () => number;
}

/**
 * Fizik tabanlı basit araç simülasyonu: hedef hıza giden sürücü, 6 ileri vites,
 * dizel motor, turbo, soğutma suyu ısınması, akü. Donanım olmadan arayüzü ve
 * hesapları geliştirmek içindir; çıktısı hep origin = 'sim' etiketlidir.
 */
export class SimulatedSource implements TelemetrySource {
  readonly origin = 'sim' as const;
  readonly label = 'Simülasyon';

  private readonly samples = new Emitter<TelemetrySample>();
  private readonly statuses = new Emitter<ConnectionStatus>();
  private conn: ConnectionStatus = { state: 'disconnected', origin: 'sim' };
  private timer: ReturnType<typeof setInterval> | null = null;
  private rng: () => number;
  private readonly now: () => number;

  private scenarioId: ScenarioId;
  private scenarioT = 0;
  private simTime: number;
  timeScale: number;
  readonly supportsFuelRatePid: boolean;

  // Durum
  private v = 0;          // m/s
  private gear = 1;
  private rpm = 0;
  private coolant: number = SIM.ambientC;
  private intake: number = SIM.ambientC;
  private engineOn = false;
  private stored = new Set<string>();
  private pending = new Set<string>();
  private overheatLogged = false;

  constructor(opts: SimOptions = {}) {
    this.rng = createRng(opts.seed ?? SIM.seed);
    this.scenarioId = opts.scenario ?? 'city';
    this.supportsFuelRatePid = opts.supportsFuelRatePid ?? false;
    this.timeScale = opts.timeScale ?? 1;
    this.now = opts.now ?? (() => Date.now());
    this.simTime = this.now();
  }

  // ---- TelemetrySource ----
  start(): void {
    if (this.timer) return;
    this.setStatus('connecting', 'Sanal adaptör');
    this.ignition(true);
    this.simTime = this.now();
    const period = 1000 / SIM.sampleHz;
    // Bağlanma gecikmesini taklit et
    setTimeout(() => {
      this.setStatus('connected', 'Sanal adaptör');
      this.timer = setInterval(() => this.emit(this.step((period / 1000) * this.timeScale)), period);
    }, 600);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.engineOn = false;
    this.v = 0;
    this.setStatus('disconnected');
  }

  onSample(fn: (s: TelemetrySample) => void): Unsubscribe { return this.samples.on(fn); }
  onStatus(fn: (s: ConnectionStatus) => void): Unsubscribe { return this.statuses.on(fn); }
  status(): ConnectionStatus { return this.conn; }

  supportedSensors(): SensorKey[] {
    const keys: SensorKey[] = ['speedKmh', 'rpm', 'coolantC', 'intakeC', 'batteryV', 'engineLoadPct', 'throttlePct', 'mafGs', 'mapKpa'];
    if (this.supportsFuelRatePid) keys.push('fuelRateLh');
    return keys;
  }

  async readDtcs(): Promise<{ stored: string[]; pending: string[] }> {
    return { stored: Array.from(this.stored), pending: Array.from(this.pending) };
  }

  // ---- Simülasyon kontrolleri (yalnızca sanal araç için) ----
  /** Kontağı aç/kapat (motor çalışır/durur). */
  ignition(on: boolean): void {
    this.engineOn = on;
    this.rpm = on ? VEHICLE.idleRpm : 0;
    if (!on) this.v = 0;
  }

  get scenario(): ScenarioId { return this.scenarioId; }
  setScenario(id: ScenarioId): void { this.scenarioId = id; this.scenarioT = 0; this.overheatLogged = false; }
  injectFault(code: string, pending = false): void { (pending ? this.pending : this.stored).add(code); }
  /** Sanal arızaları sıfırlar. Gerçek araçta karşılığı YOK (salt-okunur). */
  resetSimFaults(): void { this.stored.clear(); this.pending.clear(); }

  /**
   * Simülasyonu dt saniye ilerletir ve bir örnek döndürür. Saf hesap; testler
   * zamanlayıcı olmadan bunu doğrudan çağırır.
   */
  step(dt: number): TelemetrySample {
    const sc = SCENARIOS[this.scenarioId];
    this.scenarioT += dt;
    this.simTime += dt * 1000;
    const noise = (amp: number) => (this.rng() - 0.5) * 2 * amp;

    if (!this.engineOn) return this.sample({ speed: 0, load: 0, maf: 0, map: ATMOSPHERE_KPA, fuelLh: 0, battery: 12.5 });

    // Sürücü: hedef hıza oransal ivme
    const target = Math.max(0, sc.targetKmh(this.scenarioT) + noise(1.5)) / KMH;
    const accel = Math.min(Math.max((target - this.v) * 0.6, -3), 1.6);
    this.v = Math.max(0, this.v + accel * dt);
    if (target === 0 && this.v < 0.3) this.v = 0;

    // Vites ve devir
    const wheelRpm = (this.v / VEHICLE.wheelCircumferenceM) * 60;
    const ratio = () => VEHICLE.gearRatios[this.gear - 1] * VEHICLE.finalDrive;
    if (this.v < 1.5) this.gear = 1;
    else {
      while (this.gear < VEHICLE.gearRatios.length && wheelRpm * ratio() > VEHICLE.shiftUpRpm) this.gear++;
      while (this.gear > 1 && wheelRpm * ratio() < VEHICLE.shiftDownRpm) this.gear--;
    }
    const engineRpm = Math.max(VEHICLE.idleRpm, wheelRpm * ratio());
    this.rpm += (engineRpm - this.rpm) * Math.min(1, dt * 6);

    // Güç ihtiyacı (kW) ve yük
    const force = VEHICLE.massKg * accel
      + 0.5 * AIR_DENSITY * VEHICLE.dragArea * this.v * this.v
      + (this.v > 0 ? VEHICLE.rollingResistance * VEHICLE.massKg * G : 0);
    const powerKw = Math.max(0, (force * this.v) / 1000);
    const maxPowerKw = 81 * Math.min(1, this.rpm / 4000);
    const overrun = force < 0 && this.rpm > 1200;
    const load = overrun ? 0 : Math.min(1, 0.08 + powerKw / Math.max(maxPowerKw, 1));

    // Yakıt (gerçek tüketim modeli; tahmin edici bunu bilmez)
    const fuelLh = overrun ? 0 : FUEL.idleFuelLh + (powerKw * FUEL.bsfcGkWh) / FUEL.dieselDensityGL;

    // Turbo ve hava
    const boostFactor = Math.min(1, Math.max(0, (this.rpm - 1300) / 900));
    const map = ATMOSPHERE_KPA + load * boostFactor * 110 + noise(1);
    this.intake += (SIM.ambientC + 8 + load * 18 - this.intake) * dt * 0.05;
    const density = (map * 1000) / (287 * (this.intake + 273));
    const maf = (this.rpm / 120) * (VEHICLE.displacementL / 1000) * density * 0.9 * 1000;

    // Soğutma: ısınma, termostat, arıza senaryosunda fan çalışmaz
    const heat = 0.25 + fuelLh * 0.12;
    const thermostat = sc.coolingFault ? 117 : VEHICLE.thermostatC;
    if (this.coolant < thermostat) this.coolant += heat * dt;
    else this.coolant += (thermostat - this.coolant) * dt * 0.2;
    if (sc.coolingFault && this.coolant > 112 && !this.overheatLogged) {
      this.stored.add('P0217');
      this.overheatLogged = true;
    }

    const battery = 14.1 + noise(0.06);
    return this.sample({ speed: this.v * KMH, load, maf, map, fuelLh, battery });
  }

  private sample(p: { speed: number; load: number; maf: number; map: number; fuelLh: number; battery: number }): TelemetrySample {
    const r1 = (x: number) => Math.round(x * 10) / 10;
    return {
      t: Math.round(this.simTime),
      origin: 'sim',
      speedKmh: Math.round(p.speed),
      rpm: this.engineOn ? Math.round(this.rpm / 10) * 10 : 0,
      coolantC: Math.round(this.coolant),
      intakeC: Math.round(this.intake),
      batteryV: Math.round(p.battery * 100) / 100,
      engineLoadPct: r1(p.load * 100),
      throttlePct: r1(Math.min(100, p.load * 100 * 0.9)),
      mafGs: Math.round(p.maf * 100) / 100,
      mapKpa: Math.round(p.map),
      fuelRateLh: this.supportsFuelRatePid ? Math.round(p.fuelLh * 20) / 20 : null,
    };
  }

  private emit(s: TelemetrySample): void { this.samples.emit(s); }

  private setStatus(state: ConnectionStatus['state'], detail?: string): void {
    this.conn = { state, origin: 'sim', detail };
    this.statuses.emit(this.conn);
  }
}
