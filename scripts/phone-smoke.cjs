// iPhone PWA duman testi (Playwright). Örnek veriyle (?demo) iPhone 12 görünümünde her
// sekmenin açık ve koyu temada ekran görüntüsünü alır, konsol hatası olmadığını doğrular.
// Kullanım: npm run phone:dev  (ya da phone:build + phone:preview), sonra:
//   node scripts/phone-smoke.cjs http://localhost:5190/app/
const { chromium, devices } = require('playwright');
const fs = require('fs');

const TABS = ['status', 'park', 'assistant', 'trips', 'maintenance', 'settings'];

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

      // Asistan: öneri → telefonda yanıt, yazılı soru → (örnek) yapay zekâ, ünitede seslendir
      await page.click('.tab[aria-label="Asistan"]');
      await page.waitForSelector('.screen.assistant .as-hello');
      await page.click('.suggest-btn:has-text("P0299")');
      await page.waitForSelector('.msg.assistant.s-local');
      console.log('[dark] asistan (telefonda):', await page.textContent('.msg.assistant.s-local .bubble p'));
      await page.fill('.cmp-input', 'Uzun yola çıkmadan nelere bakmalıyım?');
      await page.press('.cmp-input', 'Enter');
      await page.waitForSelector('.msg.assistant.thinking');
      await page.screenshot({ path: `${out}assistant-thinking-dark.png` });
      await page.waitForSelector('.msg.assistant.s-demo');
      await page.click('.msg.assistant.s-demo .relay-btn');
      await page.waitForSelector('.msg.assistant.s-demo .relay-state.busy');
      await page.waitForSelector('.msg.assistant.s-demo .relay-state.t-ok', { timeout: 6000 });
      console.log('[dark] ünitede seslendir:', await page.textContent('.msg.assistant.s-demo .relay-state'));
      await page.click('.relay-toggle .tg');
      if ((await page.getAttribute('.relay-toggle .tg', 'aria-checked')) !== 'true') fail('seslendirme anahtarı açılmadı');
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}assistant-chat-dark.png` });
      await page.screenshot({ path: `${out}assistant-chat-dark-full.png`, fullPage: true });
      // Sekme değişince sohbet korunur; yeni sohbet temizler
      await page.click('.tab[aria-label="Durum"]');
      await page.click('.tab[aria-label="Asistan"]');
      const kept = await page.locator('.msg').count();
      if (kept < 4) fail(`sohbet sekme değişiminde kayboldu (${kept} mesaj)`);
      await page.click('.new-chat');
      await page.waitForSelector('.as-hello');
      console.log('[dark] asistan: sohbet korundu (', kept, 'mesaj), yeni sohbet temiz');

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

  // Gerçek kip, sahte sunucu: eşleştir → veri → çevrimdışı etiketi → 401'de Ayarlar
  {
    const API = 'https://kabin.test:8787';
    let mode = 'ok';
    const ctx = await browser.newContext({ ...devices['iPhone 12'], colorScheme: 'dark' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => fail(`[sunucu] pageerror: ${e.message}`));
    const now = Date.now();
    const bodies = {
      '/v1/me': { id: 'p1', name: 'iPhone 12', kind: 'phone', createdAt: new Date(now).toISOString() },
      '/v1/snapshot': { at: now - 60000, origin: 'real', connected: false, ignitionOn: false, odometerKm: 98000, alerts: [], dtcs: [], trip: null,
        speedKmh: null, rpm: null, coolantC: 40, intakeC: null, batteryV: 12.5, engineLoadPct: null, throttlePct: null, mafGs: null, mapKpa: null, fuelRateLh: null },
      '/v1/trips': { trips: [] },
      '/v1/park': { lat: 41, lon: 29, accuracyM: 10, at: now - 600000, source: 'headunit' },
      '/v1/park/history': { items: [] },
    };
    await page.route(`${API}/**`, (route) => {
      const req = route.request();
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (mode === 'offline') return route.abort('internetdisconnected');
      if (mode === 'unauth') return route.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: '{"error":"unauthorized","message":"x"}' });
      const path = new URL(req.url()).pathname;
      if (path === '/v1/maintenance') return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"error":"not_found","message":"yok"}' });
      if (path === '/v1/assistant') return route.fulfill({ status: 503, headers: cors, contentType: 'application/json', body: '{"error":"ai_not_configured","message":"yok"}' });
      const body = bodies[path];
      return route.fulfill({ status: body ? 200 : 404, headers: cors, contentType: 'application/json', body: JSON.stringify(body || {}) });
    });
    await page.goto(base);
    await page.waitForSelector('.screen.settings');
    await page.fill('.pair input[type="url"]', API);
    await page.fill('.pair input[type="password"]', 'test-jetonu');
    await page.click('.pair .btn.primary');
    await page.waitForSelector('.pair .result.t-ok', { timeout: 5000 });
    console.log('[sunucu] eşleştirme:', await page.textContent('.pair .result'));
    await page.click('.tab[aria-label="Durum"]');
    await page.waitForSelector('.hero');
    console.log('[sunucu] durum:', await page.textContent('.hero-text h2'), '|', await page.textContent('.fresh'));
    // Yapay zekâ anahtarı yok (503): dürüst açıklama; araç verisi sorusu yine telefonda yanıtlanır
    await page.click('.tab[aria-label="Asistan"]');
    await page.fill('.cmp-input', 'Uzun yolda nelere dikkat etmeliyim?');
    await page.press('.cmp-input', 'Enter');
    await page.waitForSelector('.msg.assistant.error');
    console.log('[sunucu] asistan 503:', await page.textContent('.msg.assistant.error p'));
    await page.fill('.cmp-input', 'Akü nasıl?');
    await page.press('.cmp-input', 'Enter');
    await page.waitForSelector('.msg.assistant.s-local');
    console.log('[sunucu] asistan (telefonda):', await page.textContent('.msg.assistant.s-local p'));
    await page.click('.tab[aria-label="Durum"]');
    mode = 'offline';
    await page.click('.topbar .icon-btn');
    await page.waitForSelector('.fresh.offline', { timeout: 5000 });
    console.log('[sunucu] çevrimdışı:', await page.textContent('.fresh'));
    await page.screenshot({ path: `${out}offline-dark.png` });
    mode = 'unauth';
    await page.click('.topbar .icon-btn');
    await page.waitForSelector('.screen.settings', { timeout: 5000 });
    console.log('[sunucu] 401 sonrası ekran:', await page.textContent('.page-head h1'));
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
