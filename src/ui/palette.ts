import type { CarPalette } from './car3d/CarView';
import type { KabinApp } from './KabinApp';
import { PAINTS } from './settings';
import type { GaugeColors } from './widgets/Gauge';

/** Canvas çizimleri CSS temasından renk alır; tema tek yerde (styles.css) tanımlı kalır. */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function carPalette(app: KabinApp): CarPalette {
  return {
    paint: PAINTS.find((p) => p.id === app.settings.paint)?.color ?? PAINTS[0].color,
    bg: cssVar('--surface-2'), text: cssVar('--text'), muted: cssVar('--muted'), line: cssVar('--line-strong'),
    ok: cssVar('--ok'), warn: cssVar('--warn'), critical: cssVar('--crit'),
    lampOn: app.night,
  };
}

export function gaugeColors(): GaugeColors {
  return { track: cssVar('--line'), value: cssVar('--accent'), red: cssVar('--crit'), text: cssVar('--text'), muted: cssVar('--muted') };
}
