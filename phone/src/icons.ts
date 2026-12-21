/** Kafa ünitesi simgelerine (src/ui/icons) ek, telefona özgü çizgi simgeler (24×24). */
import { ICONS } from '../../src/ui/icons';

const EXTRA = {
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.2h-4.2',
  external: 'M14 4.5h5.5V10M19.5 4.5 11 13M17.5 14v5.5h-13v-13H10',
  locate: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  chevron: 'M9.5 5.5 16 12l-6.5 6.5',
  copy: 'M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4',
  logout: 'M14 4.5H5.5v15H14M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  bolt: 'M13 2.5 5 13.5h6l-1 8 8-11h-6z',
  offline: 'M3 3l18 18M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4.2-2.3M19 12.5a10 10 0 0 0-3-2M12 19.5h.01',
  walk: 'M13 4.5a1.5 1.5 0 1 0 0 .01M10 21l2-6.5 3 3V21M9 11.5l1.5-4 3.5 1 2 3.5M12 14.5l-1.5-3M8 12.5l-1 2',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.8v.4',
  speaker: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  sparkle: 'M12 3.5l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8zM18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
  compose: 'M12 4.5H5.5v14h14V12M10 14l.5-3 7.5-7.5 2.5 2.5-7.5 7.5z',
  stop: 'M7 7h10v10H7z',
  send: 'M12 19V5.5M6 11.5l6-6 6 6',
} as const;

export const PHONE_ICONS = { ...ICONS, ...EXTRA } as const;
export type PhoneIcon = keyof typeof PHONE_ICONS;

const FILLED_SET: ReadonlySet<PhoneIcon> = new Set<PhoneIcon>(['play', 'pause', 'next', 'prev', 'nav', 'bolt', 'stop']);
const SVG_NS = 'http://www.w3.org/2000/svg';

export function icon(name: PhoneIcon, cls = 'ico'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', PHONE_ICONS[name]);
  if (FILLED_SET.has(name)) path.setAttribute('fill', 'currentColor');
  else {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(path);
  return svg;
}
