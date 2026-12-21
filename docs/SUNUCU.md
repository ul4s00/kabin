# Kabin sunucusu — ulas-server kurulumu

Kabin sunucusu tek bir Node 22 süreci: API (`/v1/…`), AI ağ geçidi, iPhone PWA (`/app/…`) ve arayüz güncellemeleri.
Ek npm paketi yok: `node:http` + `node:sqlite` (SQLite dosyası) + `node:crypto`.
Uç listesi: [API.md](API.md). Ayarlar: [`server/.env.example`](../server/.env.example).

Yerleşim (bu belge bunu varsayar):

| Ne | Nerede |
|---|---|
| Depo (kod, derlenmiş sunucu) | `/opt/kabin` (senin kullanıcın sahip) |
| Veri: `kabin.db`, `backups/`, `releases/` | `/var/lib/kabin` (yalnızca `kabin` kullanıcısı) |
| Ayarlar ve API anahtarı | `/etc/kabin/kabin.env` (yalnızca root) |
| Servis | `kabin.service` (`kabin` kullanıcısıyla, kısıtlı) |

Komutlar Linux Mint (Ubuntu tabanlı) içindir; her blok olduğu gibi kopyalanıp yapıştırılabilir.

## 1. Node 22 kurulumu

```bash
node --version 2>/dev/null || echo "node yok"
```
`v22.13.0` veya daha yeniyse bu adımı atla. Değilse (NodeSource deposu):
```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node --version   # v22.13 veya üstü olmalı (node:sqlite bayraksız)
which node       # /usr/bin/node olmalı; değilse deploy/*.service içindeki yolu değiştir
```

## 2. Depoyu çekme ve derleme

```bash
sudo mkdir -p /opt/kabin && sudo chown "$USER": /opt/kabin
git clone https://github.com/ul4s00/kabin.git /opt/kabin
cd /opt/kabin
npm ci
npm run check          # tip kontrolü + testler + derlemeler; hepsi yeşil olmalı
npm run server:build   # server/dist/ üretir (check zaten yapar; tek başına da çalışır)
```

## 3. Servis kullanıcısı, veri klasörü ve ayarlar

```bash
sudo useradd --system --home-dir /var/lib/kabin --shell /usr/sbin/nologin kabin 2>/dev/null || true
sudo install -d -o kabin -g kabin -m 700 /var/lib/kabin /var/lib/kabin/releases /var/lib/kabin/backups
sudo install -d -m 755 /etc/kabin
sudo install -m 600 /opt/kabin/server/.env.example /etc/kabin/kabin.env
sudo nano /etc/kabin/kabin.env
```
`kabin.env` içinde:
- `ANTHROPIC_API_KEY=` satırına anahtarı yaz (boş bırakılırsa asistan "yapılandırılmamış" der, ünite çevrimdışı asistana döner).
- `KABIN_DATA_DIR` / `KABIN_PHONE_DIR` satırlarını yorumdan **çıkarma**: servis dosyası bunları `/var/lib/kabin` ve `/opt/kabin/dist-phone` yapar (bu dosyadaki değer onları ezer).
- İsteğe bağlı asistan ayarları: `KABIN_AI_HISTORY_TURNS` (cihaz başına hatırlanan soru-yanıt, varsayılan 6; 0 kapatır), `KABIN_AI_HISTORY_TTL_MIN` (sohbet belleği süresi, 30 dk), `KABIN_RELAY_TTL_S` (ünitede seslendirme mesajının ömrü, 120 sn), `KABIN_RELAY_PER_MIN` (telefon başına dakikalık seslendirme sınırı, 20). Sohbet belleği (`chat_turns`) ve seslendirme kuyruğu (`relay`) `kabin.db` içinde durur, yedeklere de girer.
- `KABIN_HOST=127.0.0.1` kalsın: dışarıya Tailscale açar (5. adım).

## 4. Cihaz jetonu üretme

Kolaylık için bir kabuk işlevi tanımla (komutlar `kabin` kullanıcısıyla, servisle aynı veritabanında çalışır):
```bash
cat >> ~/.bashrc <<'EOF'
kabin-token() { (cd /opt/kabin && sudo -u kabin env KABIN_DATA_DIR=/var/lib/kabin node --disable-warning=ExperimentalWarning server/dist/server/src/cli/token.js "$@"); }
EOF
source ~/.bashrc
```
Sonra:
```bash
kabin-token create --name "Juke ünite" --kind headunit
kabin-token create --name "iPhone" --kind phone
kabin-token create --name "Park kestirmesi" --kind shortcut
kabin-token list
kabin-token revoke <id>      # jetonu iptal eder (kayıt kalır, istekler 401 alır)
```
Jeton **yalnızca bir kez** yazdırılır; veritabanında yalnızca SHA-256 özeti durur. Kaybolursa yenisini üret, eskisini iptal et.

Türlerin yetkileri: `headunit` her şey · `phone` okuma + park + asistan + ünitede seslendirme · `shortcut` okuma + park.

> Geliştirmede (depo klasöründe, `./data` ile): `npm run server:token -- create --name "Deneme" --kind headunit`

## 5. systemd servisi

```bash
sudo cp /opt/kabin/deploy/kabin.service /opt/kabin/deploy/kabin-backup.service /opt/kabin/deploy/kabin-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now kabin.service kabin-backup.timer
systemctl status kabin --no-pager
curl -s http://127.0.0.1:8787/v1/health; echo
```
Günlük: `journalctl -u kabin -f` (jeton, anahtar ve istek gövdesi günlüğe yazılmaz).

Servis kısıtlı çalışır: `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, yazılabilir tek yer `/var/lib/kabin`.

## 6. Tailscale ile erişim (HTTPS)

Port açmadan ünite ve iPhone'dan erişim:
```bash
curl -fsSL https://tailscale.com/install.sh | sh     # kurulu değilse
sudo tailscale up
sudo tailscale serve --bg --https=443 http://127.0.0.1:8787
tailscale serve status
```
Adres: `https://<makine-adı>.<tailnet>.ts.net` (ör. `https://ulas-server.xxxx.ts.net`). Tailscale yönetim panelinde **MagicDNS** ve **HTTPS sertifikaları** açık olmalı.
Komut sürümüne göre farklıysa `tailscale serve --help` (doğrulanacak).

Ünite ve iPhone aynı tailnet'e katılır; uygulamaya taban adres olarak bu adres ve kendi jetonları girilir.

iPhone PWA'sı (`/app/`) aynı kökenden çalışır. Tarayıcıdan gelen istekler için kökeni izin listesine ekle (liste verilince varsayılanların yerine geçer, Android'i de yaz):
```bash
sudo nano /etc/kabin/kabin.env
# KABIN_CORS_ORIGINS=https://appassets.androidplatform.net,https://ulas-server.xxxx.ts.net
sudo systemctl restart kabin
```

Deneme (başka bir tailnet cihazından):
```bash
curl -s https://ulas-server.xxxx.ts.net/v1/health
curl -s -H "Authorization: Bearer <jeton>" https://ulas-server.xxxx.ts.net/v1/me
```

## 7. Yedekleme

`kabin-backup.timer` her gece 03:30'da `/var/lib/kabin/backups/kabin-<tarih>.db` üretir (SQLite `VACUUM INTO`, servis çalışırken güvenli), son 14 kopyayı tutar.
```bash
sudo systemctl start kabin-backup.service      # hemen bir yedek
sudo ls -l /var/lib/kabin/backups
systemctl list-timers kabin-backup.timer
```
Aynı diskte olduğu için ara sıra başka bir yere kopyala, ör.:
```bash
sudo rsync -a /var/lib/kabin/backups/ /media/$USER/YEDEK/kabin/
```
Geri yükleme:
```bash
sudo systemctl stop kabin
sudo -u kabin cp /var/lib/kabin/backups/kabin-<tarih>.db /var/lib/kabin/kabin.db
sudo -u kabin rm -f /var/lib/kabin/kabin.db-wal /var/lib/kabin/kabin.db-shm
sudo systemctl start kabin
```

## 8. Güncelleme

```bash
cd /opt/kabin
git pull
npm ci
npm run check
sudo systemctl restart kabin
curl -s http://127.0.0.1:8787/v1/health; echo
```
Servis dosyaları değiştiyse önce 5. adımdaki `cp` + `daemon-reload` komutlarını tekrarla.

### Arayüz paketi yayınlama (`/v1/update/web`)
Kafa ünitesi en yüksek sürümlü `kabin-web-X.Y.Z.zip` dosyasını alır (sha256 ile doğrular):
```bash
sudo install -o kabin -g kabin -m 600 kabin-web-0.2.0.zip /var/lib/kabin/releases/
curl -s -H "Authorization: Bearer <ünite jetonu>" http://127.0.0.1:8787/v1/update/web; echo
```

### iPhone PWA dosyaları (`/app/`)
`KABIN_PHONE_DIR` (servis için `/opt/kabin/dist-phone`) içindeki dosyalar sunulur; uzantısız yollar `index.html`'e düşer. PWA derlemesi henüz bu depoda yok (Aşama 5); klasör yoksa `/app/` 404 döner.

## Sorun giderme

| Belirti | Bak |
|---|---|
| `systemctl status kabin` hata | `journalctl -u kabin -n 50 --no-pager` |
| `Başlatılamadı: KABIN_PORT geçersiz` | `/etc/kabin/kabin.env` içindeki sayılar |
| 401 `unauthorized` | Jeton doğru mu, `kabin-token list` ile iptal edilmiş mi |
| 403 `cors_denied` | Tarayıcı kökeni `KABIN_CORS_ORIGINS` içinde mi |
| 503 `ai_not_configured` | `ANTHROPIC_API_KEY` boş; ekle ve `sudo systemctl restart kabin` |
| 502 `ai_error` | Günlükte `Anthropic API <kod> (<tür>)` satırı (anahtar yazılmaz) |
