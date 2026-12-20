// iPhone PWA duman testi (Playwright). Örnek veriyle (?demo) iPhone 12 görünümünde her
// sekmenin açık ve koyu temada ekran görüntüsünü alır, konsol hatası olmadığını doğrular.
// Kullanım: npm run phone:dev  (ya da phone:build + phone:preview), sonra:
//   node scripts/phone-smoke.cjs http://localhost:5190/app/
const { chromium, devices } = require('playwright');
const fs = require('fs');

const TABS = ['status', 'park', 'trips', 'maintenance', 'settings'];

(async () => {
  const out = process.env.OUT_DIR || 'test-results/phone/';
  fs.mkdirSync(out, { recursive: true });
  const base = (process.argv[2] || 'http://localhost:5190/app/').replace(/\/?$/, '/');
  const browser = await chromium.launch();
  const errors = [];
  const fail = (msg) => { errors.push(msg); console.error('HATA:', msg); };

  for (const scheme of ['dark', 'light']) {
    const ctx = await browser.newContext({ ...devices['iPhone 12'], colorScheme: scheme, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => fail(`[${scheme}] pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') fail(`[${scheme}] console: ${m.text()}`); });

    for (const tab of TABS) {
      await page.goto(`${base}?demo#${tab}`);
      await page.waitForSelector('.screen:not(:has(.skeleton))', { timeout: 5000 });
      await page.waitForTimeout(450);
      if (!(await page.isVisible('.chips .badge'))) fail(`[${scheme}] ${tab}: ÖRNEK VERİ etiketi yok`);
      const active = await page.getAttribute('.tab.active', 'aria-label');
      console.log(`[${scheme}] ${tab}: aktif sekme "${active}", başlık "${(await page.textContent('.page-head h1')) || ''}"`);
      await page.screenshot({ path: `${out}${tab}-${scheme}.png` });
      if (scheme === 'dark') await page.screenshot({ path: `${out}${tab}-${scheme}-full.png`, fullPage: true });
    }

    if (scheme === 'dark') {
      // Simülasyon kaynağı: belirgin etiket
      await page.goto(`${base}?demo&origin=sim#status`);
      await page.waitForSelector('.sim-banner', { timeout: 5000 });
      await page.waitForTimeout(400);
      console.log('[dark] simülasyon şeridi:', (await page.textContent('.sim-banner strong')) || '');
      await page.screenshot({ path: `${out}status-sim-dark.png`, fullPage: true });

      // Sekme çubuğu ile gezinti ve dokunma alanı ölçüsü
      await page.click('.tab[aria-label="Park"]');
      await page.waitForSelector('.park-hero');
      const box = await page.locator('.tab').first().boundingBox();
      if (!box || box.height < 44) fail(`sekme dokunma alanı küçük: ${box && box.height}`);
      console.log('[dark] sekme yüksekliği:', box && Math.round(box.height), 'px');

      // "Buraya park ettim" akışı (örnek modda sabit konum)
      await page.click('.park-here .btn');
      await page.waitForSelector('.park-here .btn.primary');
      await page.screenshot({ path: `${out}park-confirm-dark.png` });
      await page.click('.park-here .btn.primary');
      await page.waitForSelector('.toast.show');
      console.log('[dark] park kaydı bildirimi:', await page.textContent('.toast'));

      // Grafik çubuğuna dokun
      await page.click('.tab[aria-label="Yolculuk"]');
      await page.waitForSelector('.bar-col');
      await page.locator('.bar-col').nth(2).click();
      console.log('[dark] grafik seçimi:', await page.textContent('.chart-cap'));

      // Kestirme rehberi
      await page.click('.tab[aria-label="Ayarlar"]');
      await page.click('.settings .rows .row');
      await page.waitForSelector('.sheet-wrap.open');
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}guide-dark.png` });
      await page.click('.sheet-head .icon-btn');
      // Bağlantıyı dene (örnek)
      await page.click('.pair .btn.primary');
      await page.waitForSelector('.pair .result');
      console.log('[dark] bağlantı denemesi:', await page.textContent('.pair .result'));
    }
    await ctx.close();
  }

  // Eşleşmemiş gerçek kip: Ayarlar'a yönlenmeli, hata olmamalı
  const ctx = await browser.newContext({ ...devices['iPhone 12'], colorScheme: 'dark' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`[eşleşmemiş] pageerror: ${e.message}`));
  await page.goto(base);
  await page.waitForSelector('.screen.settings');
  console.log('[eşleşmemiş] açılış ekranı:', await page.textContent('.page-head h1'));
  await page.screenshot({ path: `${out}unpaired-dark.png` });
  await ctx.close();

  await browser.close();
  if (errors.length) { console.error(`${errors.length} hata`); process.exit(1); }
  console.log('TAMAM: konsol hatası yok, ekran görüntüleri:', out);
})();
