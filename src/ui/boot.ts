import { h } from './dom';

/**
 * Açılış animasyonu (sağa bakan stilize crossover yan profili; ön = sağ): profil çizgisi çizilir, ardından ad belirir.
 * Dokununca atlanır; oturum başına bir kez; "hareketi azalt" açıksa gösterilmez.
 */
const SILHOUETTE = 'M64 118 L34 118 L36 94 C38 80 46 70 60 64 L92 40 C104 32 116 30 132 30 L196 32 C214 34 228 44 244 60 L262 74 C292 78 314 84 324 96 L328 118 L290 118 M64 118 a22 22 0 0 1 44 0 M246 118 a22 22 0 0 1 44 0 M108 118 L246 118';

export function playBoot(root: HTMLElement, reduceMotion: boolean): Promise<void> {
  let seen = false;
  try {
    seen = sessionStorage.getItem('kabin.boot') === '1';
    sessionStorage.setItem('kabin.boot', '1');
  } catch { /* depolama kapalı (kısıtlı çerçeve): her açılışta göster */ }
  if (seen || reduceMotion || new URLSearchParams(location.search).has('skipboot')) return Promise.resolve();

  const overlay = h('div', { class: 'boot', attrs: { role: 'presentation' } });
  overlay.innerHTML = `
    <svg class="boot-car" viewBox="0 0 360 150" aria-hidden="true">
      <path class="boot-line" d="${SILHOUETTE}" pathLength="1"/>
      <circle class="boot-eye" cx="314" cy="92" r="4.5"/>
    </svg>
    <div class="boot-word">KABİN</div>
    <div class="boot-sub">Juke 1.5 dCi · akıllı kabin</div>`;
  root.append(overlay);

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      overlay.classList.add('out');
      setTimeout(() => { overlay.remove(); resolve(); }, 380);
    };
    overlay.addEventListener('pointerdown', finish);
    setTimeout(finish, 2600);
  });
}
