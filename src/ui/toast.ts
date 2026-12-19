import type { KabinApp, ToastKind } from './KabinApp';
import { h } from './dom';

const TOAST_MS = 3800;

export function mountToasts(app: KabinApp, host: HTMLElement): void {
  app.toasts.on(({ text, kind }: { text: string; kind: ToastKind }) => {
    const el = h('div', { class: `toast ${kind}`, text, attrs: { role: 'status' } });
    host.append(el);
    while (host.children.length > 3) host.firstElementChild?.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, TOAST_MS);
  });
}
