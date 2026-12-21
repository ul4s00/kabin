# Kabin — Sistem mimarisi ve teknoloji yığını

## Genel bakış

```
                         ┌──────────────────────── ulas-server (Linux Mint, 7/24) ───────────────────────┐
                         │  Kabin Sunucusu (Node 22 + node:http + SQLite)                                 │
                         │   /v1/assistant  → AI ağ geçidi (Claude vb.; anahtarlar yalnızca burada)       │
                         │   /v1/sync       → yolculuk, bakım, hafıza eşitleme (cihaz başına jeton)       │
                         │   /v1/park       → son park konumu (iPhone Kestirmeler'den)                    │
                         │   /v1/update     → arayüz paketi + APK sürümleri                               │
                         │   /app           → iPhone PWA                                                  │
                         └───────────────▲───────────────────────────────▲────────────────────────────────┘
                                         │ Tailscale (WireGuard, port açmadan)│
┌────────────── Kafa ünitesi (Android, root yok) ───────────────┐    ┌──────┴────── iPhone 12 ──────┐
│  Kotlin kabuğu (APK) — Aşama 1–2                               │    │  PWA: araç durumu, yolculuk, │
│   • Launcher (HOME), WebView barındırıcı                       │    │  bakım, son park konumu      │
│   • ObdService: ön plan servisi, ELM327 BT SPP, salt-okunur    │    │  Kestirmeler: park konumu    │
│     izin listesi, 1 Hz örnek kaydı (SQLite)                    │    │  Asistan: ses/yazı → ünite   │
│   • MediaController (NotificationListener), nav intent'leri    │    └──────────────────────────────┘
│   • Ses: SpeechRecognizer / Vosk, TextToSpeech, mikrofon seçimi│
│   • JS köprüsü: window.KabinAndroid  ⇄  PlatformBridge         │
│ ───────────────────────────────────────────────────────────── │
│  Arayüz (bu depo: TypeScript + Vite, çerçevesiz)               │
│   src/core      saf mantık: telemetri, sim, yolculuk, yakıt,   │
│                 arıza, bakım, asistan, sürüş kilidi            │
│   src/platform  PlatformBridge sözleşmesi + tarayıcı taklidi   │
│   src/ui        ekranlar, 3B araç, göstergeler, tema           │
└───────────────────────▲────────────────────────────────────────┘
                        │ Bluetooth Classic (SPP)
                 ELM327 uyumlu OBD adaptörü (vLinker MC+ / OBDLink MX+) → aracın OBD soketi
```

## Teknoloji yığını ve gerekçeler

| Katman | Seçim | Neden |
|---|---|---|
| Arayüz | **TypeScript (strict) + Vite, çerçevesiz DOM + Canvas 2D** | Tek kod tarayıcıda, kafa ünitesinde (WebView) ve iPhone PWA'sında çalışır. Paket 78 KB JS; React/Three.js gibi ağır kütüphane yok. Ulaş'ın mevcut Vite/TS deneyimiyle aynı. Arayüz güncellemesi APK yeniden kurmadan yapılabilir. |
| Android kabuğu | **Kotlin, minSdk donanıma göre (hedef 24+)** | Launcher, Bluetooth, ön plan servisi, medya ve ses gibi işletim sistemi işleri yerel kodda daha güvenilir. Arayüz kapalıyken (ör. navigasyon tam ekranken) OBD kaydı sürer. |
| OBD | **ELM327 protokolü, Bluetooth Classic SPP** | Root gerektirmez, Android'de standart. Çözümleme (`src/core/obd`) TS'te test edildi; Kotlin tarafı yalnızca taşıma + aynı izin listesi. |
| 3B | **Kendi Canvas 2D çizicimiz** | WebGL'siz/zayıf GPU'da çalışır. İleride Juke'a daha yakın bir model istenirse aynı arayüzle glTF + WebGL'e geçilebilir. |
| Asistan | **Sağlayıcı zinciri:** Çevrimdışı kurallar → Sunucu (LLM) → geri dönüş. Ünitenin mikrofonu arızalı: iPhone'daki Asistan sorar, yanıt `/v1/assistant/relay` kuyruğuyla ünitede seslendirilir (`src/sync/RelayPoller.ts`, kontak açıkken ~6 sn'de bir) | Araç soruları internet olmadan, anında, veri cihazdan çıkmadan yanıtlanır. Sunucu tarafında model değiştirmek istemciyi etkilemez. |
| Sunucu | **Node 22 (`node:http`) + SQLite (`node:sqlite`)**, systemd servisi — çerçeve/ek paket yok (başta Fastify düşünülmüştü) | Aynı dil (TS), `src/core` paylaşılabilir. Tek kullanıcı için SQLite yeterli ve yedeklemesi kolay. |
| Ağ | **Tailscale** | Port açmadan, uçtan uca şifreli, hem mobil veride hem evde çalışır. |
| iPhone | **PWA** (+ Kestirmeler) | Mac'te Xcode/geliştirici hesabı gerekmeden başlar. |
| Test | **Vitest** (çekirdek) + **Playwright** (arayüz, 1024×600 ve 1280×720) | Her adımda `npm run check`. |

## Temel ilkeler (kodda nasıl uygulandığı)

1. **Gerçek ve simülasyon verisi ayrı.** Her örnek `origin: 'sim' | 'real'` taşır. `TripComputer` farklı kaynaktan örneği reddeder. Depolama `scoped(kv, origin)` ile ayrı anahtar alanlarında (`kabin.sim.*` / `kabin.real.*`). Arayüzde sürekli görünen **SİMÜLASYON** etiketi.
2. **Salt-okunur.** `TelemetrySource` arayüzünde yazma/silme yöntemi yok. `readOnlyGuard.ts` izin listesi; Kotlin istemcisi aynı listeyi ikinci kilit olarak uygular.
3. **Sürüş kilidi.** `DriveGuard` (8 km/s'te 2 sn → sürüş; 3 km/s altında 3 sn → park). Sürüşte: klavye, ana ekran düzenleme, ayar formları kapalı; uzun listeler kısaltılır; asistan yalnızca ses ve tek dokunuşluk hazır komutlarla.
4. **Mevcut sistemi bozmama.** Kabin yalnızca "varsayılan ana ekran" olur; ünitenin uygulamaları "Uygulamalar" ekranından açılır, hiçbiri değiştirilmez.
5. **Gizli anahtar istemcide yok.** İstemci sunucuya cihaz jetonu ile gider; AI anahtarları sunucunun ortam değişkenlerinde.
6. **Düşük donanım.** Çerçevesiz DOM, yalnızca değişen metni yazma (`setText`), canvas'lar yalnızca değişince ve görünürken çizer, DPR en fazla 1,5, "Animasyonları azalt" ayarı.

## Sözleşmeler

### PlatformBridge (arayüz ⇄ Android)
`src/platform/PlatformBridge.ts`: `listApps`, `launchApp`, `navTargets`, `navigate`, `media`, `mediaCommand`, `onMedia`, `online`.
Android'de kabuk `window.KabinAndroid` nesnesini ekler; ince bir TS sarmalayıcı (`AndroidBridge.ts`, Aşama 1) bunu aynı arayüze çevirir.

### TelemetrySource (veri kaynağı)
`src/core/telemetry/source.ts`: `start/stop`, `onSample`, `onStatus`, `supportedSensors`, `readDtcs`. `SimulatedSource` hazır; `AndroidObdSource` (Aşama 2) kabuktaki `ObdService`'ten örnek alır.

### Sunucu API (Aşama 3, taslak)
| Uç | Gövde | Yanıt |
|---|---|---|
| `POST /v1/assistant` | `{ utterance, driving, vehicle: {origin, speedKmh, coolantC, batteryV}, memory }` | `{ text }` |
| `POST /v1/sync/trips` | `TripRecord[]` (yalnızca `origin: 'real'`) | `{ accepted }` |
| `POST /v1/park` | `{ lat, lon, accuracy, at }` | `204` |
| `GET /v1/update/web` | — | `{ version, url, sha256 }` |

Hepsi `Authorization: Bearer <cihaz jetonu>` ister. Jetonlar sunucuda üretilir ve tek tek iptal edilebilir.
