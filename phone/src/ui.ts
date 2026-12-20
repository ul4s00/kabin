/** Telefon arayüzü yapı taşları: kart, rozet, düğme, boş durum, bildirim. */
import { h } from '../../src/ui/dom';
import { icon, type PhoneIcon } from './icons';

export { h };

type Child = Node | string | null | undefined | false;
export type Tone = 'ok' | 'warn' | 'crit' | 'info' | 'muted' | 'accent';

export function card(cls: string, ...children: Child[]): HTMLElement {
  return h('section', { class: `card ${cls}`.trim() }, ...children);
}

export function sectionTitle(text: string, extra?: Node): HTMLElement {
  return h('div', { class: 'sec-title' }, h('h2', { text }), extra ?? null);
}

export function badge(text: string, tone: Tone): HTMLElement {
  return h('span', { class: `badge t-${tone}`, text });
}

export function dot(tone: Tone): HTMLElement {
  return h('span', { class: `dot t-${tone}`, attrs: { 'aria-hidden': 'true' } });
}

export interface BtnOpts { icon?: PhoneIcon; cls?: string; label?: string; disabled?: boolean }

export function btn(text: string, onClick: () => void, opts: BtnOpts = {}): HTMLButtonElement {
  const b = h('button', {
    class: `btn ${opts.cls ?? ''}`.trim(),
    attrs: { type: 'button', ...(opts.label ? { 'aria-label': opts.label } : {}) },
    on: { click: () => onClick() },
  });
  if (opts.icon) b.append(icon(opts.icon));
  if (text) b.append(h('span', { text }));
  if (opts.disabled) b.disabled = true;
  return b;
}

export function linkBtn(text: string, href: string, opts: BtnOpts = {}): HTMLAnchorElement {
  const a = h('a', { class: `btn ${opts.cls ?? ''}`.trim(), attrs: { href, target: '_blank', rel: 'noopener' } });
  if (opts.icon) a.append(icon(opts.icon));
  a.append(h('span', { text }));
  return a;
}

/** Büyük rakam + birim. */
export function bigValue(value: string, unit: string, cls = ''): HTMLElement {
  return h('div', { class: `big ${cls}`.trim() }, h('span', { class: 'big-num', text: value }), unit ? h('span', { class: 'big-unit', text: unit }) : null);
}

export function empty(ic: PhoneIcon, title: string, text: string, action?: HTMLElement): HTMLElement {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty-ico' }, icon(ic)),
    h('h3', { text: title }),
    h('p', { text }),
    action ?? null);
}

/** Sayfa başlığı: büyük başlık + alt satır. */
export function pageHead(title: string, sub?: Node | string | null): HTMLElement {
  return h('header', { class: 'page-head' },
    h('h1', { text: title }),
    sub ? (typeof sub === 'string' ? h('p', { class: 'page-sub', text: sub }) : sub) : null);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, tone: Tone = 'info'): void {
  let el = document.querySelector<HTMLElement>('.toast');
  if (!el) {
    el = h('div', { class: 'toast', attrs: { role: 'status', 'aria-live': 'polite' } });
    document.body.append(el);
  }
  el.className = `toast t-${tone}`;
  el.textContent = text;
  requestAnimationFrame(() => el?.classList.add('show'));
  if (toastTimer !== undefined) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el?.classList.remove('show'), 2800);
}
