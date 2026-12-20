import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// iPhone eşlik uygulaması (PWA). Sunucu bunu /app/ altında yayınlar.
// Hedef: iOS Safari 15+ (iPhone 12 ve sonrası).
export default defineConfig({
  root: fileURLToPath(new URL('./phone', import.meta.url)),
  base: '/app/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: fileURLToPath(new URL('./dist-phone', import.meta.url)),
    emptyOutDir: true,
    target: ['es2020', 'safari15'],
    cssTarget: 'safari15',
    assetsInlineLimit: 0,
  },
  server: { port: 5190 },
  preview: { port: 5191 },
});
