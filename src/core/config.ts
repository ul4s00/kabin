/**
 * Çekirdek ayarları. Araca özgü sayılar burada durur, kodun içine gömülmez.
 * Değerler 2014 Nissan Juke 1.5 dCi (K9K, 6 ileri manuel) için yaklaşık değerlerdir;
 * gerçek araçla doğrulanmadıkça yalnızca simülasyonda ve varsayılan olarak kullanılır.
 */
export const VEHICLE = {
  name: 'Nissan Juke 1.5 dCi',
  year: 2014,
  engine: 'K9K 1.5 dCi (dizel)',
  massKg: 1400,           // araç + sürücü
  dragArea: 0.84,         // Cd·A (m²)
  rollingResistance: 0.011,
  wheelCircumferenceM: 2.09, // 215/55 R17
  finalDrive: 4.13,
  gearRatios: [3.73, 2.05, 1.32, 0.97, 0.76, 0.63],
  displacementL: 1.461,
  idleRpm: 820,
  redlineRpm: 4500,
  maxRpm: 5000,
  shiftUpRpm: 2300,
  shiftDownRpm: 1300,
  thermostatC: 90,
  tankL: 46,
} as const;

export const FUEL = {
  dieselDensityGL: 832,   // g/L
  bsfcGkWh: 255,          // kısmi yükte ortalama özgül yakıt tüketimi
  idleFuelLh: 0.6,
  /** MAF ile dizel tahmini: hava/yakıt oranı yükle düşer (rölantide çok fakir). */
  afrIdle: 60,
  afrFullLoad: 19,
  calibrationMin: 0.6,
  calibrationMax: 1.6,
  /** Yeni kalibrasyon eskisiyle bu oranda harmanlanır (tek ölçüm hatasını yumuşatır). */
  calibrationBlend: 0.5,
  instMinSpeedKmh: 5,
} as const;

export const TRIP = {
  /** Örnekler arası bu süreden uzun boşluk entegre edilmez (bağlantı kopması). */
  maxGapS: 5,
  movingKmh: 2,
  /** Bundan kısa yolculuklar kaydedilmez. */
  minDistanceKm: 0.2,
  historyLimit: 200,
} as const;

export const DRIVE_GUARD = {
  enterKmh: 8,
  enterHoldS: 2,
  exitKmh: 3,
  exitHoldS: 3,
} as const;

export const ALERTS = {
  coolantHighC: 105,
  coolantColdC: 60,
  batteryLowV: 12.0,
  batteryChargeLowV: 13.2, // motor çalışırken bunun altı şarj sorunu olabilir
  batteryHighV: 15.0,
} as const;

export const SIM = {
  sampleHz: 5,
  ambientC: 14,
  seed: 1907,
} as const;
