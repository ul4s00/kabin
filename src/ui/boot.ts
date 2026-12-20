import { h } from './dom';

/**
 * Açılış animasyonu (Juke'a benzeyen crossover yan profili; ön = sağ):
 * gövde çizgisi çizilir, tekerlekler ve camlar belirir, farlar yanar, üstünden
 * bir ışık geçer, ardından ad belirir. Toplam ≤ 2,5 sn; yalnızca transform,
 * opacity ve SVG çizgi ofseti canlandırılır (düşük donanımda akıcı).
 * Dokununca ya da bir tuşa basınca atlanır; oturum başına bir kez;
 * "hareketi azalt" açıksa gösterilmez.
 */
const BODY = 'M35 98 L35 52 C36 50 40 48 46 47 L62 36 C95 22 130 18 152 18 C168 18 180 19 188 20 L241 54 C266 55 296 56 312 58 C320 59 325 61 325 65 L325 99 C325 102 323 105 318 105 L302 105 A33 31 0 0 0 236 105 L125 105 A33 31 0 0 0 59 105 L40 105 C37 105 35 102 35 98 Z';
const GLASS = 'M236 55 L190 24 C170 22 150 22 130 24 L82 33 C77 35 76 40 80 44 Z M155 23 L155 48';
const TAIL = 'M36 55 L58 52 L52 60 L36 62 Z';
const DRL = 'M296 58.5 L321 61.5';
/** Sahne süresi ve kararma: 2,0 + 0,35 sn */
const HOLD_MS = 2000;
const FADE_MS = 350;

export function playBoot(root: HTMLElement, reduceMotion: boolean): Promise<void> {
  let seen = false;
  try {
    seen = sessionStorage.getItem('kabin.boot') === '1';
    sessionStorage.setItem('kabin.boot', '1');
  } catch { /* depolama kapalı (kısıtlı çerçeve): her açılışta göster */ }
  if (seen || reduceMotion || new URLSearchParams(location.search).has('skipboot')) return Promise.resolve();

  const overlay = h('div', { class: 'boot', attrs: { role: 'presentation', 'aria-hidden': 'true' } });
  overlay.innerHTML = `
    <div class="boot-stage">
      <svg class="boot-car" viewBox="0 0 360 140">
        <defs>
          <linearGradient id="bootSweep" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stop-color="#5fd0bd" stop-opacity="0"/>
            <stop offset="0.5" stop-color="#bff3ea" stop-opacity="0.55"/>
            <stop offset="1" stop-color="#5fd0bd" stop-opacity="0"/>
          </linearGradient>
          <radialGradient id="bootGlow">
            <stop offset="0" stop-color="#fff1cf" stop-opacity="0.9"/>
            <stop offset="1" stop-color="#fff1cf" stop-opacity="0"/>
          </radialGradient>
          <clipPath id="bootClip"><path d="${BODY}"/></clipPath>
        </defs>
        <line class="boot-floor" x1="10" y1="128.5" x2="350" y2="128.5"/>
        <path class="boot-fill" d="${BODY}"/>
        <path class="boot-glass" d="${GLASS}"/>
        <circle class="boot-wheel" cx="92.4" cy="105" r="22" pathLength="1"/>
        <circle class="boot-wheel" cx="269.5" cy="105" r="22" pathLength="1"/>
        <path class="boot-line" d="${BODY}" pathLength="1"/>
        <g clip-path="url(#bootClip)"><rect class="boot-sweep" x="-60" y="0" width="60" height="140" fill="url(#bootSweep)"/></g>
        <path class="boot-tail" d="${TAIL}"/>
        <path class="boot-drl" d="${DRL}"/>
        <circle class="boot-halo" cx="319" cy="81" r="16" fill="url(#bootGlow)"/>
        <circle class="boot-eye" cx="319" cy="81" r="5"/>
      </svg>
      <div class="boot-word">KABİN</div>
      <div class="boot-sub">Juke 1.5 dCi · akıllı kabin</div>
    </div>
    <div class="boot-progress"></div>`;
  root.append(overlay);

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', finish);
      overlay.classList.add('out');
      setTimeout(() => { overlay.remove(); resolve(); }, FADE_MS);
    };
    overlay.addEventListener('pointerdown', finish);
    window.addEventListener('keydown', finish);
    setTimeout(finish, HOLD_MS);
  });
}
