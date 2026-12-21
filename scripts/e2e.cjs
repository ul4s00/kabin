// Uçtan uca test: sunucu + kafa ünitesi (Vite dev) + iPhone PWA, gerçek tarayıcıyla (Playwright).
// Kullanım: npm run e2e
//   E2E_SHOTS=klasör     ekran görüntülerini kaydet
//   E2E_DRIVE_S=35       simülasyonda sürüş süresi (sn, gerçek zaman; 20× hızla)
//   E2E_HEADED=1         tarayıcıyı görünür aç
// Kendi kendine yeter: geçici veri klasörü, rastgele boş portlar, kendi jetonları.
// Bitince bütün süreçler kapanır ve geçici klasör silinir. Başarısızlıkta çıkış kodu 1.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const NODE_FLAGS = ['--disable-warning=ExperimentalWarning'];
const SERVER_MAIN = path.join(ROOT, 'server/dist/server/src/main.js');
const TOKEN_CLI = path.join(ROOT, 'server/dist/server/src/cli/token.js');
const VITE_BIN = path.join(ROOT, 'node_modules/vite/bin/vite.js');
const DRIVE_MS = Number(process.env.E2E_DRIVE_S || 35) * 1000;
const SHOTS = process.env.E2E_SHOTS ? path.resolve(process.env.E2E_SHOTS) : null;
/** Telefon "otomatik" kaynakta önce gerçek veriyi sorar; bu uçların 404'ü beklenir (gerçek veri yok, park yok). */
const EXPECTED_404 = [/\/v1\/snapshot\?origin=real$/, /\/v1\/maintenance\?origin=real$/, /\/v1\/park$/];
/** Sunucuda yapay zekâ anahtarı verilmedi: genel soru 503 ai_not_configured alır (telefon bunu açıklar). */
const EXPECTED_503 = [/\/v1\/assistant$/];

const t0 = Date.now();
const procs = [];
let tmp = null;
let browser = null;
let checks = 0;

const sec = () => `${((Date.now() - t0) / 1000).toFixed(1)} sn`;
const log = (...a) => console.log(`[${sec()}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class E2EError extends Error {}
function check(cond, msg) {
  if (!cond) throw new E2EError(msg);
  checks++;
  log('  ✓', msg);
}

// ---- Süreçler ----
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function run(label, cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...opts });
  if (r.status !== 0) {
    throw new E2EError(`${label} başarısız (çıkış ${r.status}):\n${(r.stdout || '').slice(-2000)}${(r.stderr || '').slice(-2000)}`);
  }
  return r.stdout;
}

function start(label, cmd, args, env) {
  // Ayrı süreç grubu: kapatırken torunlar (esbuild vb.) da ölür.
  const child = spawn(cmd, args, { cwd: ROOT, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = [];
  const keep = (b) => { out.push(b.toString()); if (out.length > 200) out.shift(); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const p = { label, child, out, exited: false };
  child.on('exit', () => { p.exited = true; });
  procs.push(p);
  return p;
}

async function stopAll() {
  for (const p of procs) {
    if (p.exited) continue;
    try { process.kill(-p.child.pid, 'SIGTERM'); } catch { /* zaten kapalı */ }
  }
  const until = Date.now() + 4000;
  while (procs.some((p) => !p.exited) && Date.now() < until) await sleep(50);
  for (const p of procs) {
    if (p.exited) continue;
    try { process.kill(-p.child.pid, 'SIGKILL'); } catch { /* zaten kapalı */ }
  }
}

async function waitHttp(url, proc, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (proc.exited) throw new E2EError(`${proc.label} beklenmedik biçimde kapandı:\n${proc.out.join('').slice(-2000)}`);
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* henüz açılmadı */ }
    await sleep(150);
  }
  throw new E2EError(`${proc.label} ${timeoutMs / 1000} sn içinde yanıt vermedi (${url})`);
}

// ---- HTTP yardımcıları ----
/** fetch yolu normalleştirir (`..` silinir); yol kaçışı denemeleri için ham istek. */
function rawGet(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method: 'GET', headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function poll(what, fn, timeoutMs) {
  const until = Date.now() + timeoutMs;
  let last;
  while (Date.now() < until) {
    last = await fn();
    if (last.ok) return last;
    await sleep(500);
  }
  throw new E2EError(`${what} ${timeoutMs / 1000} sn içinde gerçekleşmedi (son durum: ${JSON.stringify(last.info ?? null)})`);
}

// ---- Tarayıcı ----
function watchErrors(page, label, errors) {
  page.on('pageerror', (e) => errors.push(`[${label}] pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    const status = /Failed to load resource: the server responded with a status of (\d+)/.exec(m.text())?.[1];
    const expected = status === '404' ? EXPECTED_404 : status === '503' ? EXPECTED_503 : [];
    if (expected.some((re) => re.test(url))) {
      log(`  · [${label}] beklenen ${status}: ${url.replace(/^https?:\/\/[^/]+/, '')}`);
      return;
    }
    errors.push(`[${label}] console: ${m.text()}${url ? ` (${url})` : ''}`);
  });
}

async function shot(page, name) {
  if (!SHOTS) return;
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

// ---- Ana akış ----
async function main() {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kabin-e2e-'));
  const dataDir = path.join(tmp, 'data');
  const phoneDir = path.join(tmp, 'phone');
  log('Geçici klasör:', tmp);

  // 1. Derleme
  log('Sunucu derleniyor (npm run server:build)…');
  run('Sunucu derlemesi', 'npm', ['run', '-s', 'server:build']);
  log('iPhone PWA derleniyor (geçici klasöre)…');
  run('PWA derlemesi', process.execPath, [VITE_BIN, 'build', '-c', 'vite.phone.config.ts', '--outDir', phoneDir, '--emptyOutDir', '--logLevel', 'warn']);
  check(fs.existsSync(path.join(phoneDir, 'index.html')), 'PWA derlendi (index.html var)');

  // 2. Sunucu ve Vite
  const serverPort = await freePort();
  let vitePort = await freePort();
  while (vitePort === serverPort) vitePort = await freePort();
  const serverBase = `http://127.0.0.1:${serverPort}`;
  const viteBase = `http://127.0.0.1:${vitePort}`;
  const serverEnv = {
    PATH: process.env.PATH, HOME: process.env.HOME, TZ: process.env.TZ || 'UTC',
    KABIN_DATA_DIR: dataDir, KABIN_PHONE_DIR: phoneDir, KABIN_RELEASES_DIR: path.join(tmp, 'releases'),
    KABIN_HOST: '127.0.0.1', KABIN_PORT: String(serverPort),
    KABIN_CORS_ORIGINS: `${viteBase},http://localhost:${vitePort}`,
    ANTHROPIC_API_KEY: '',
  };
  const server = start('Kabin sunucusu', process.execPath, [...NODE_FLAGS, SERVER_MAIN], serverEnv);
  const vite = start('Vite dev sunucusu', process.execPath, [VITE_BIN, '--port', String(vitePort), '--strictPort', '--host', '127.0.0.1'], { ...process.env, BROWSER: 'none' });
  await waitHttp(`${serverBase}/v1/health`, server, 15000);
  log('Sunucu hazır:', serverBase);

  const token = (kind, name) => {
    const out = run(`Jeton (${kind})`, process.execPath, [...NODE_FLAGS, TOKEN_CLI, 'create', '--name', name, '--kind', kind], { env: serverEnv });
    const t = out.split('\n').map((s) => s.trim()).find((s) => /^kbn_\S+$/.test(s));
    if (!t) throw new E2EError(`Jeton CLI çıktısında jeton yok:\n${out}`);
    return t;
  };
  const unitToken = token('headunit', 'E2E ünite');
  const phoneToken = token('phone', 'E2E iPhone');
  check(unitToken !== phoneToken, 'Jeton CLI ile headunit ve phone jetonları üretildi');

  await waitHttp(`${viteBase}/`, vite, 30000);
  log('Vite hazır:', viteBase);

  const api = async (p, tok = phoneToken, init = {}) => {
    const headers = { ...(init.headers || {}) };
    if (tok) headers.authorization = `Bearer ${tok}`;
    const res = await fetch(`${serverBase}${p}`, { ...init, headers });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { status: res.status, body };
  };

  const json = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  browser = await chromium.launch({ headless: !process.env.E2E_HEADED });
  const errors = [];

  // 3. Kafa ünitesi
  log('Kafa ünitesi açılıyor…');
  const unitCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'tr-TR' });
  const unit = await unitCtx.newPage();
  watchErrors(unit, 'ünite', errors);
  await unit.goto(`${viteBase}/?skipboot&scenario=idle&screen=settings`);
  await unit.waitForSelector('.server-form', { timeout: 15000 });
  await unit.fill('.server-form input[aria-label="Sunucu adresi"]', serverBase);
  await unit.fill('.server-form input[aria-label="Cihaz jetonu"]', unitToken);
  await unit.click('.server-form button:has-text("Kaydet")');
  await unit.click('.server-form button:has-text("Bağlantıyı dene")');
  await unit.waitForFunction(() => /Bağlandı/.test(document.querySelector('.server-card')?.textContent || ''), null, { timeout: 10000 })
    .catch(async () => { throw new E2EError(`Ünite "Bağlandı" demedi: ${await unit.textContent('.server-card')}`); });
  const unitCard = await unit.textContent('.server-card');
  check(/Bağlandı: E2E ünite \(kafa ünitesi\)/.test(unitCard), 'Ünite sunucuya bağlandı ("Bağlandı: E2E ünite (kafa ünitesi)")');
  await shot(unit, 'unite-ayarlar');

  const driveStart = Date.now();
  await unit.evaluate(() => { window.kabin.app.sim.setScenario('city'); window.kabin.app.sim.timeScale = 20; });
  log(`Şehir senaryosu 20× hızla ${DRIVE_MS / 1000} sn sürülüyor…`);
  await unit.evaluate(() => window.kabin.shell.go('home'));
  let maxKmh = 0;
  for (let waited = 0; waited < DRIVE_MS; waited += 1000) {
    await sleep(1000);
    const v = await unit.evaluate(() => window.kabin.app.latest?.speedKmh ?? 0);
    maxKmh = Math.max(maxKmh, v || 0);
  }
  check(maxKmh > 20, `Simülasyonda araç hareket etti (en yüksek ${Math.round(maxKmh)} km/sa)`);
  await shot(unit, 'unite-surus');
  await unit.evaluate(() => window.kabin.app.setIgnition(false));
  log('Kontak kapatıldı; eşitleme bekleniyor…');

  // 4. Sunucu API'si (telefon jetonuyla)
  const synced = await poll('Sürüş yolculuğunun ve son anlık durumun sunucuya ulaşması', async () => {
    const trips = await api('/v1/trips?origin=sim&limit=200');
    const snap = await api('/v1/snapshot?origin=sim');
    const fresh = trips.status === 200 ? trips.body.trips.filter((t) => t.startedAt >= driveStart - 60_000) : [];
    const ok = fresh.length > 0 && snap.status === 200 && snap.body.ignitionOn === false;
    return { ok, trips, snap, fresh, info: { trips: trips.status, fresh: fresh.length, snap: snap.status, ignitionOn: snap.body?.ignitionOn } };
  }, 30000);
  check(synced.snap.status === 200 && synced.snap.body.origin === 'sim', 'GET /v1/snapshot?origin=sim → 200, origin "sim"');
  const simTrips = synced.trips.body.trips;
  check(simTrips.length >= 1 && simTrips.every((t) => t.origin === 'sim'), `GET /v1/trips?origin=sim → ${simTrips.length} yolculuk, hepsi sim`);
  const drive = synced.fresh[0];
  check(drive.distanceKm >= 0.2, `Sürüş yolculuğu kaydedildi (${drive.distanceKm.toFixed(1)} km, ${Math.round(drive.durationS)} sn)`);
  const mnt = await api('/v1/maintenance?origin=sim');
  check(mnt.status === 200 && mnt.body.origin === 'sim', 'GET /v1/maintenance?origin=sim → 200, origin "sim"');
  check((await api('/v1/snapshot?origin=real')).status === 404, 'GET /v1/snapshot?origin=real → 404 (gerçek alana sızma yok)');
  const realTrips = await api('/v1/trips?origin=real');
  check(realTrips.status === 200 && realTrips.body.trips.length === 0, 'GET /v1/trips?origin=real → boş liste');
  check((await api('/v1/maintenance?origin=real')).status === 404, 'GET /v1/maintenance?origin=real → 404');
  check((await api('/v1/snapshot')).status === 400, 'origin verilmeden /v1/snapshot → 400');

  // 5. iPhone PWA
  log('iPhone 12 emülasyonuyla PWA açılıyor…');
  const phoneCtx = await browser.newContext({ ...devices['iPhone 12'], locale: 'tr-TR', timezoneId: 'Europe/Istanbul', colorScheme: 'dark' });
  const phone = await phoneCtx.newPage();
  watchErrors(phone, 'iPhone', errors);
  await phone.goto(`${serverBase}/app/`);
  await phone.waitForSelector('.screen.settings', { timeout: 10000 });
  await phone.fill('.pair input[aria-label="Sunucu adresi"]', serverBase);
  await phone.fill('.pair input[aria-label="Cihaz jetonu"]', phoneToken);
  await phone.click('.pair button:has-text("Bağlantıyı dene")');
  await phone.waitForSelector('.pair .result', { timeout: 10000 });
  const pairText = await phone.textContent('.pair .result');
  check(/Bağlandı: E2E iPhone \(telefon\)/.test(pairText), `iPhone eşleşti ("${pairText.trim()}")`);
  await shot(phone, 'iphone-ayarlar');

  await phone.click('.tab[aria-label="Durum"]');
  await phone.waitForSelector('.sim-banner', { timeout: 10000 });
  const chips = await phone.$$eval('.page-head .badge', (b) => b.map((x) => x.textContent));
  check(chips.includes('SİMÜLASYON'), 'Durum: SİMÜLASYON etiketi görünüyor');
  check(/SİMÜLASYON VERİSİ/.test(await phone.textContent('.sim-banner')), 'Durum: simülasyon şeridi görünüyor');
  await shot(phone, 'iphone-durum');

  await phone.click('.tab[aria-label="Yolculuk"]');
  await phone.waitForSelector('.screen.trips .row.trip', { timeout: 10000 });
  const expected = Math.min(50, simTrips.length);
  const sub = (await phone.textContent('.screen.trips .page-sub')) || '';
  const rows = await phone.locator('.screen.trips .row.trip').count();
  check(sub.includes(`Son ${expected} yolculuk`) && rows === expected, `Yolculuk: "${sub}", ${rows} satır (sunucuda ${simTrips.length})`);
  check((await phone.$$eval('.page-head .badge', (b) => b.map((x) => x.textContent))).includes('SİMÜLASYON'), 'Yolculuk: SİMÜLASYON etiketi görünüyor');
  await shot(phone, 'iphone-yolculuk');

  // 5b. Asistan: telefonda yerel yanıt → kafa ünitesinde seslendirme; yapay zekâ anahtarı yok → 503 açıklaması
  log('Asistan: iPhone\'dan sor, kafa ünitesinde seslendir…');
  await unit.evaluate(() => { window.kabin.app.sim.setScenario('idle'); window.kabin.app.setIgnition(true); });
  await phone.click('.tab[aria-label="Asistan"]');
  await phone.waitForSelector('.screen.assistant .as-ctx', { timeout: 10000 });
  check(await phone.$('.screen.assistant .as-ctx.sim') !== null, 'Asistan: bağlam kartı simülasyon verisini gösteriyor');
  await phone.fill('.cmp-input', 'Son yolculuğum nasıldı?');
  await phone.press('.cmp-input', 'Enter');
  await phone.waitForSelector('.msg.assistant.s-local', { timeout: 10000 });
  const localText = ((await phone.textContent('.msg.assistant.s-local .bubble p')) || '').trim();
  check(/km/.test(localText), `Asistan: son yolculuk telefonda yanıtlandı ("${localText}")`);
  await phone.click('.msg.assistant.s-local .relay-btn');
  await unit.waitForFunction((t) => {
    const s = document.querySelector('.assistant');
    return s?.getAttribute('data-open') === 'true' && s.querySelector('.as-reply')?.textContent === t;
  }, localText, { timeout: 25000 }).catch(async () => {
    throw new E2EError(`Kafa ünitesi iPhone yanıtını göstermedi (yanıt: "${await unit.textContent('.assistant .as-reply')}")`);
  });
  const unitMeta = (await unit.textContent('.assistant .as-meta')) || '';
  check(/E2E iPhone · telefondan/.test(unitMeta), `Kafa ünitesi yanıtı gösterip seslendirdi ("${unitMeta}")`);
  if (SHOTS) await unit.waitForTimeout(700); // açılış animasyonu bitsin
  await shot(unit, 'unite-asistan-iphone');
  await phone.waitForSelector('.msg.assistant.s-local .relay-state.t-ok', { timeout: 15000 });
  check(/okundu/.test(await phone.textContent('.msg.assistant.s-local .relay-state')), 'iPhone: "Kafa ünitesinde okundu" durumu');
  await shot(phone, 'iphone-asistan');
  check((await api('/v1/assistant/relay', phoneToken, json('POST', { text: 'x' }))).status === 202, 'Telefon jetonuyla POST /v1/assistant/relay → 202');
  check((await api('/v1/assistant/relay', unitToken, json('POST', { text: 'x' }))).status === 403, 'Ünite jetonuyla POST /v1/assistant/relay → 403');
  check((await api('/v1/assistant/relay?after=0')).status === 403, 'Telefon jetonuyla GET /v1/assistant/relay → 403 (kuyruğu yalnızca ünite okur)');
  await phone.fill('.cmp-input', 'Uzun yolda nelere dikkat etmeliyim?');
  await phone.press('.cmp-input', 'Enter');
  await phone.waitForSelector('.msg.assistant.error', { timeout: 10000 });
  check(/yapılandırılmamış/.test(await phone.textContent('.msg.assistant.error')), 'Anahtarsız sunucu: genel soruda "yapay zekâ yapılandırılmamış" açıklaması');
  await unit.evaluate(() => window.kabin.app.setIgnition(false));

  // 6. Güvenlik
  log('Güvenlik denetimleri…');
  check((await api('/v1/me', null)).status === 401, 'Jetonsuz /v1/me → 401');
  check((await api('/v1/me', 'kbn_uydurma')).status === 401, 'Uydurma jetonla /v1/me → 401');
  const me = await api('/v1/me');
  check(me.status === 200 && me.body.kind === 'phone', 'Telefon jetonuyla /v1/me → phone');
  const forged = { ...synced.snap.body, origin: 'real', at: Date.now() };
  const w1 = await api('/v1/snapshot', phoneToken, json('POST', forged));
  check(w1.status === 403 && w1.body.error === 'forbidden', 'Telefon jetonuyla POST /v1/snapshot → 403 forbidden');
  check((await api('/v1/snapshot?origin=real')).status === 404, 'Reddedilen yazma gerçek alana bir şey bırakmadı');
  check((await api('/v1/sync/trips', phoneToken, json('POST', { trips: [] }))).status === 403, 'Telefon jetonuyla POST /v1/sync/trips → 403');
  check((await api('/v1/maintenance', phoneToken, json('PUT', mnt.body))).status === 403, 'Telefon jetonuyla PUT /v1/maintenance → 403');
  check((await api('/v1/update/web')).status === 403, 'Telefon jetonuyla GET /v1/update/web → 403');
  check((await api('/v1/update/web', unitToken)).status === 204, 'Ünite jetonuyla GET /v1/update/web → 204 (yayın yok)');
  const evil = await fetch(`${serverBase}/v1/health`, { headers: { origin: 'https://kotu.example' } });
  check(evil.status === 403 && evil.headers.get('access-control-allow-origin') === null, 'İzinsiz kökenden istek → 403 cors_denied');
  const dbName = path.basename(dataDir);
  for (const p of ['/app/../' + dbName + '/kabin.db', `/app/..%2f${dbName}%2fkabin.db`, `/app/%2e%2e/${dbName}/kabin.db`, '/app/..%5c..%5cpackage.json',
    `/v1/update/web/files/..%2f${dbName}%2fkabin.db`]) {
    const r = await rawGet(serverPort, p, { authorization: `Bearer ${unitToken}` });
    check(r.status === 404 && !r.body.includes('SQLite'), `Yol geçişi ${p} → 404`);
  }

  // 7. Hata yok
  await unit.waitForTimeout(300);
  check(errors.length === 0, errors.length ? `Sayfa hataları:\n  ${errors.join('\n  ')}` : 'Hiçbir sayfada pageerror/console error yok');
  await unitCtx.close();
  await phoneCtx.close();
}

async function cleanup() {
  if (browser) await browser.close().catch(() => undefined);
  await stopAll();
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
}

let interrupted = false;
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (interrupted) return;
    interrupted = true;
    console.error(`\nDurduruldu (${sig}); süreçler kapatılıyor…`);
    void cleanup().then(() => process.exit(130));
  });
}

main().then(async () => {
  await cleanup();
  log(`TAMAM: ${checks} denetim geçti.${SHOTS ? ` Ekran görüntüleri: ${SHOTS}` : ''}`);
  process.exit(0);
}, async (err) => {
  const msg = err instanceof E2EError ? err.message : `Beklenmeyen hata: ${err && err.stack ? err.stack : err}`;
  console.error(`\n[${sec()}] BAŞARISIZ: ${msg}`);
  for (const p of procs) {
    const tail = p.out.join('').split('\n').slice(-15).join('\n').trim();
    if (tail) console.error(`\n--- ${p.label} son günlük satırları ---\n${tail}`);
  }
  await cleanup();
  process.exit(1);
});
