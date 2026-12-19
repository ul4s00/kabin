/** Simülasyon senaryoları: zamana göre hedef hız (km/s). */
export type ScenarioId = 'idle' | 'city' | 'highway' | 'mixed' | 'overheat';

export interface Scenario {
  id: ScenarioId;
  label: string;
  targetKmh: (tS: number) => number;
  /** Senaryo soğutma sistemi arızası içeriyor mu */
  coolingFault?: boolean;
}

/** Dur-kalk şehir trafiği: ~90 sn'lik döngü. */
function city(t: number): number {
  const cycle = t % 90;
  if (cycle < 12) return 0;                 // ışıkta bekle
  if (cycle < 40) return 48;
  if (cycle < 50) return 30;
  if (cycle < 75) return 52;
  return 20;
}

function highway(t: number): number {
  if (t < 25) return 60 + t * 2;            // rampadan çık
  return 112 + 8 * Math.sin(t / 40);
}

export const SCENARIOS: Readonly<Record<ScenarioId, Scenario>> = {
  idle: { id: 'idle', label: 'Rölanti', targetKmh: () => 0 },
  city: { id: 'city', label: 'Şehir içi', targetKmh: city },
  highway: { id: 'highway', label: 'Otoyol', targetKmh: highway },
  mixed: {
    id: 'mixed', label: 'Karışık',
    targetKmh: (t) => (t % 600 < 300 ? city(t) : highway(t % 300)),
  },
  overheat: { id: 'overheat', label: 'Hararet (arıza)', targetKmh: city, coolingFault: true },
};
