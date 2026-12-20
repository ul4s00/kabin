# Android ⇄ arayüz köprüsü (v1)

Kotlin kabuğu arayüzü bir WebView'de açar (`WebViewAssetLoader`, köken `https://appassets.androidplatform.net`).
Arayüz tarafındaki sarmalayıcı: `src/platform/AndroidBridge.ts`. Kotlin tarafı: `android/app/.../KabinBridge.kt`.

## JS → Android: `window.KabinAndroid` (addJavascriptInterface)
Tüm değerler dize/boolean'dır; yapılar JSON dizesi olarak geçer. Uzun işler (OBD, arıza okuma) sonucu olayla döndürür.

| Yöntem | Dönüş | Not |
|---|---|---|
| `bridgeVersion()` | `"1"` | Sürüm uyuşmazsa arayüz tarayıcı taklidine düşer |
| `listApps()` | JSON `AppEntry[]` | `src/platform/PlatformBridge.ts` |
| `launchApp(pkg)` | boolean | |
| `navTargets()` | JSON `NavTarget[]` | yüklü navigasyon uygulamaları |
| `navigate(destination, pkgOrEmpty)` | boolean | Yandex: `yandexnavi://`, Google: `google.navigation:q=`, geri dönüş `geo:0,0?q=` |
| `mediaState()` | JSON `MediaState` ya da `"null"` | NotificationListener izni gerekir |
| `mediaCommand(cmd)` | void | `play` `pause` `next` `previous` |
| `isOnline()` | boolean | |
| `lastLocation()` | JSON `{lat,lon,accuracyM,at}` ya da `"null"` | |
| `obdStart()` / `obdStop()` | void | ön plan servisi |
| `obdStatus()` | JSON `ConnectionStatus` (`origin: "real"`) | |
| `obdSupported()` | JSON `SensorKey[]` | PID keşfinden |
| `obdReadDtcs()` | void | sonuç `obd.dtcs` olayıyla |
| `speak(text)` / `listen()` | void | Android TTS / SpeechRecognizer; sonuç `speech.*` olaylarıyla |

### v1 ekleri (geriye uyumlu)
`bridgeVersion()` hâlâ `"1"`. Aşağıdakiler isteğe bağlıdır; arayüz kullanmadan önce
`typeof window.KabinAndroid.obdDevices === 'function'` gibi denetlemeli, yoksa eski davranışa düşmelidir.

| Yöntem | Dönüş | Not |
|---|---|---|
| `obdDevices()` | JSON `{address,name}[]` | Eşleştirilmiş Bluetooth aygıtları. İzin yoksa izni ister ve `[]` döner |
| `obdSelectDevice(address)` | boolean | OBD adaptörünü seçer (kalıcı). Bağlantı açıksa yeni adaptörle yeniden başlar |
| `obdSelectedDevice()` | dize | Seçili adres ya da `""` |
| `mediaAccessGranted()` | boolean | Bildirim erişimi (medya durumu için) verildi mi |
| `openMediaAccessSettings()` | void | "Bildirim erişimi" ayar ekranını açar |
| `shellInfo()` | JSON `{versionName, sdkInt}` | Tanı ekranı için |

## Android → JS: olaylar
Kotlin `evaluateJavascript("window.dispatchEvent(new CustomEvent('kabin:native',{detail:" + json + "}))")` çağırır.
`detail = { type, payload }`:

| type | payload |
|---|---|
| `obd.sample` | `TelemetrySample` (`origin: "real"`) |
| `obd.status` | `ConnectionStatus` |
| `obd.dtcs` | `{ stored: string[], pending: string[] }` |
| `media.state` | `MediaState` ya da `null` |
| `ignition` | `{ on: boolean }` |
| `night` | `{ on: boolean }` (far sinyali/ünite gece modu varsa) |
| `network` | `{ online: boolean }` |
| `speech.result` | `{ text: string }` · `speech.error` `{ error: string }` |
| `obd.dtcsError` | `{ error: string }` — v1 eki: arıza okuma başarısız (bağlı değil, araç yanıt vermedi…) |

`speech.error` değerleri: `no-match` `timeout` `network` `audio` `permission` `busy` `server` `client` `unavailable` `unknown`.
`ignition` olayı henüz gönderilmiyor: ünitenin kontak (ACC) yayını donanımda **doğrulanacak**.
`night` olayı sistem gece modu (`uiMode`) değişince gönderilir.

## Güvenlik
- Köprü yalnızca kendi kökenimizden (`appassets.androidplatform.net`) yüklenen sayfaya eklenir; başka URL'ye gidilirse kaldırılır.
- OBD'ye giden her komut Kotlin tarafında da salt-okunur izin listesinden geçer (TS ile aynı test vektörleri: `shared/obd-vectors.json`).
- `addJavascriptInterface` sayfadaki **tüm çerçevelere** eklenir: arayüz üçüncü taraf `<iframe>` yerleştirmemeli. Kabuk ana çerçevede başka kökene gidişi engeller, başka kökende başlayan sayfada köprü yöntemleri hiçbir şey yapmaz.
