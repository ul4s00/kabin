/** Kabin telefon uygulaması (PWA) girişi. `?demo`: sunucusuz örnek veri. */
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
import './styles/assistant.css';
import { App } from './app';
import type { OriginPref } from './prefs';
import { browserStore, MemoryStringStore } from './storage';

const params = new URLSearchParams(location.search);
const demo = params.has('demo');
const o = params.get('origin');
const origin: OriginPref | null = o === 'real' || o === 'sim' || o === 'auto' ? o : null;

const root = document.getElementById('app');
if (root) new App(root, demo ? new MemoryStringStore() : browserStore(), demo, origin);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => undefined);
  });
}
