// Arayüz akış testi (Playwright). Kullanım: npm run dev, sonra: node scripts/ui-smoke.cjs http://localhost:5180
// Ekran boyutu: VIEWPORT=1024x600 (varsayılan 1280x720). Görüntüler OUT_DIR'e (varsayılan test-results/).
// Park, asistan, ana ekran düzenleme, sürüş kilidi, hararet uyarısı ve yolculuk kaydını sınar.
const { chromium } = require('playwright');
(async () => {
  const out = process.env.OUT_DIR || 'test-results/';
  require('fs').mkdirSync(out, { recursive: true });
  const base = process.argv[2] || 'http://localhost:5180';
  const browser = await chromium.launch();
  const [vw, vh] = (process.env.VIEWPORT || '1280x720').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const log = (...a) => console.log(...a);
  await page.goto(`${base}/?skipboot&scenario=idle&theme=night`);
  await page.waitForTimeout(1500);
  log('1 park durumu:', await page.textContent('.pill.drive'));

  // Asistan: park hâlinde yaz
  await page.click('.ptt');
  await page.waitForTimeout(300);
  log('2 asistan meta:', await page.textContent('.as-meta'), '| form görünür:', await page.isVisible('.as-form'));
  for (const q of ['Evim Kadıköy Moda', 'eve git', 'motor sıcaklığı kaç', 'gece moduna geç', 'bana fıkra anlat']) {
    await page.fill('.as-input', q);
    await page.press('.as-input', 'Enter');
    await page.waitForTimeout(250);
    log(`   "${q}" →`, await page.textContent('.as-reply'));
  }
  await page.screenshot({ path: out + 'flow-assistant.png' });
  await page.click('.assistant .as-head .icon-btn');

  // Ana ekran düzenleme (park)
  await page.click('.st-actions .btn');
  await page.waitForTimeout(200);
  log('3 düzenleme modu:', await page.isVisible('.edit-overlay'));
  await page.click('[data-widget="media"] .edit-overlay .btn.ghost'); // gizle
  await page.waitForTimeout(200);
  log('   medya gizlendi, gizli çubuğu:', (await page.textContent('.hidden-bar')).trim());
  await page.screenshot({ path: out + 'flow-edit.png' });
  await page.click('.hidden-bar .chip'); // geri ekle
  await page.click('.st-actions .btn'); // bitti

  // Sürüşe geç
  await page.evaluate(() => { window.kabin.app.sim.setScenario('city'); window.kabin.app.sim.timeScale = 5; });
  await page.waitForTimeout(5000);
  log('4 sürüş durumu:', await page.textContent('.pill.drive'), '| hız', await page.textContent('.big-num'));
  await page.click('.st-actions .btn');
  await page.waitForTimeout(300);
  log('   sürüşte düzenle → toast:', await page.textContent('.toasts'));
  await page.click('.ptt');
  await page.waitForTimeout(300);
  log('   sürüşte asistan form gizli:', !(await page.isVisible('.as-form')), '| meta:', await page.textContent('.as-meta'));
  await page.click('.as-chips .chip >> text=Araç durumu');
  await page.waitForTimeout(300);
  log('   hızlı komut yanıtı:', await page.textContent('.as-reply'));
  await page.screenshot({ path: out + 'flow-driving.png' });

  // Hararet senaryosu, 20x
  await page.evaluate(() => { window.kabin.app.sim.setScenario('overheat'); window.kabin.app.sim.timeScale = 20; });
  await page.waitForFunction(() => document.querySelector('.alert-bar')?.getAttribute('data-kind') === 'critical', null, { timeout: 60000 });
  log('5 uyarı:', await page.textContent('.alert-bar'));
  await page.evaluate(() => window.kabin.shell.go('diagnostics'));
  await page.waitForTimeout(600);
  log('   arıza listesi:', (await page.$$eval('.dtc-code strong', (e) => e.map((x) => x.textContent))).join(','));
  await page.screenshot({ path: out + 'flow-overheat.png' });

  // Kontak kapat → yolculuk kaydı
  await page.evaluate(() => window.kabin.app.sim.stop());
  await page.waitForTimeout(500);
  await page.evaluate(() => window.kabin.shell.go('trips'));
  await page.waitForTimeout(400);
  log('6 geçmiş:', await page.textContent('.trip-history .muted.small'));
  log('   ilk satır:', await page.textContent('.trip-row'));
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('trips')));
  log('   depolama anahtarları:', stored.join(', '));
  await page.screenshot({ path: out + 'flow-trips.png' });
  console.log('ERRORS:', JSON.stringify(errors));
  await browser.close();
})();
