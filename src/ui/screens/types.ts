import type { ChangeKind, KabinApp } from '../KabinApp';
import type { Shell } from '../Shell';

export type ScreenId = 'home' | 'vehicle' | 'trips' | 'diagnostics' | 'maintenance' | 'apps' | 'settings';

export interface Screen {
  el: HTMLElement;
  /** Durum çubuğunda başlığın yanında gösterilecek ekran düğmeleri */
  actions?: HTMLElement;
  update(kind: ChangeKind): void;
  destroy(): void;
}

export type ScreenFactory = (app: KabinApp, shell: Shell) => Screen;
