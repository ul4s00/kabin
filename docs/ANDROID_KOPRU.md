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

## Güvenlik
- Köprü yalnızca kendi kökenimizden (`appassets.androidplatform.net`) yüklenen sayfaya eklenir; başka URL'ye gidilirse kaldırılır.
- OBD'ye giden her komut Kotlin tarafında da salt-okunur izin listesinden geçer (TS ile aynı test vektörleri: `shared/obd-vectors.json`).
