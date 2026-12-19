import { button, h } from '../dom';
import { WIDGET_LABELS, type WidgetPref } from '../settings';
import { createWidget, type Widget } from '../widgets/homeWidgets';
import type { ScreenFactory } from './types';

/** Özelleştirilebilir ana ekran. Düzenleme yalnızca park hâlinde açılır. */
export const homeScreen: ScreenFactory = (app, shell) => {
  const grid = h('div', { class: 'home-grid' });
  const hiddenBar = h('div', { class: 'hidden-bar' });
  const editBtn = button('Düzenle', () => undefined, { icon: 'edit', cls: 'ghost small needs-parked' });
  const el = h('div', { class: 'screen home' }, grid, hiddenBar);
  let widgets: Widget[] = [];
  let editing = false;

  const save = (list: WidgetPref[]) => { app.updateSettings({ widgets: list }); build(); };

  const move = (i: number, d: number) => {
    const list = [...app.settings.widgets];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    save(list);
  };

  function build(): void {
    widgets.forEach((w) => w.destroy());
    const prefs = app.settings.widgets;
    widgets = prefs.filter((p) => p.visible).map((p) => createWidget(p.id, app, shell));
    grid.replaceChildren(...widgets.map((w) => {
      w.el.classList.toggle('tall', w.size === 'tall');
      w.el.classList.toggle('wide', w.size === 'wide');
      if (editing) {
        const i = prefs.findIndex((p) => p.id === w.id);
        w.el.append(h('div', { class: 'edit-overlay' },
          button('', () => move(i, -1), { icon: 'up', cls: 'icon-btn', title: 'Öne al' }),
          button('', () => move(i, 1), { icon: 'down', cls: 'icon-btn', title: 'Geriye al' }),
          button('Gizle', () => save(prefs.map((p) => p.id === w.id ? { ...p, visible: false } : p)), { icon: 'hide', cls: 'ghost small' })));
      }
      return w.el;
    }));
    const hidden = prefs.filter((p) => !p.visible);
    hiddenBar.replaceChildren(...(editing && hidden.length
      ? [h('span', { class: 'muted', text: 'Gizli:' }), ...hidden.map((p) => button(WIDGET_LABELS[p.id], () => save(prefs.map((q) => q.id === p.id ? { ...q, visible: true } : q)), { icon: 'plus', cls: 'chip' }))]
      : []));
    el.classList.toggle('editing', editing);
    editBtn.querySelector('span')!.textContent = editing ? 'Bitti' : 'Düzenle';
    widgets.forEach((w) => w.update('status'));
  }

  editBtn.addEventListener('click', app.parkedOnly(() => { editing = !editing; build(); }));
  build();

  return {
    el,
    actions: editBtn,
    update(kind) {
      if (kind === 'drive' && app.driving && editing) { editing = false; build(); }
      widgets.forEach((w) => w.update(kind));
    },
    destroy() { widgets.forEach((w) => w.destroy()); },
  };
};
