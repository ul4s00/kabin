import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Kafa üniteleri çoğu zaman eski Android System WebView ile gelir.
// Bu yüzden derleme hedefi bilerek düşük tutuldu (Chrome 74 ≈ Android 9 dönemi).
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: ['es2019', 'chrome74'],
    cssTarget: 'chrome74',
    assetsInlineLimit: 0,
  },
  server: { port: 5180 },
});
