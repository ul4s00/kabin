# Kabin — Android kabuğu

> **Durum:** `:obd-core` bu depoda derlenir ve test edilir. **`:app` bu ortamda derlenmedi**
> (Android SDK yok); MacBook'ta Android Studio ile derlenecek. Kod Android 14 (API 34)
> çerçeve API'lerine göre yazıldı ve çerçeve sınıflarına karşı tip denetiminden geçirildi,
> ancak gerçek AGP derlemesi, kaynak birleştirme ve cihaz testi henüz yapılmadı.

## Modüller
| Modül | Ne | Derleme |
|---|---|---|
| `obd-core/` | Saf Kotlin/JVM (hedef 17): salt-okunur kilit (`ReadOnlyGuard`), PID/DTC çözümleme, `Transport`, `Elm327Session`, `PidDiscovery`, `Poller`, `ObdRunner`, `TelemetrySample` JSON | Her yerde: `./gradlew :obd-core:test` |
| `app/` | Launcher (HOME), tam ekran WebView + `WebViewAssetLoader`, `KabinBridge` (`window.KabinAndroid`), `ObdService` (ön plan, Bluetooth SPP), `MediaListener`, navigasyon intent'leri | Yalnızca Android SDK varken dahil edilir |

`settings.gradle.kts`, `local.properties` içinde `sdk.dir` ya da `ANDROID_HOME`/`ANDROID_SDK_ROOT` yoksa `:app`'i hiç dahil etmez.
Sürümler birlikte sabitlendi: Gradle 8.14.3 · Kotlin 2.1.21 · AGP 8.7.3 · compileSdk 35 · targetSdk 34 · minSdk 24.

Salt-okunur kural TS çekirdeğiyle aynıdır ve iki taraf da `shared/obd-vectors.json` ortak vektörleriyle test edilir.
Mod 04 (arıza silme), UDS yazma/kontrol servisleri, `ATSH` vb. **hiçbir zaman** adaptöre yazılmaz.

## MacBook'ta derleme (Android Studio)
1. **Android Studio**'yu kurun (Ladybug 2024.2 ya da daha yeni). İlk açılışta SDK'yı indirsin;
   SDK Manager'dan **Android 15 (API 35) SDK Platform** ve **Build-Tools**'u kurun.
2. Arayüzü derleyin (depo kökünde): `npm install && npm run build` → `dist/` oluşur.
   APK derlenirken `dist/` içeriği otomatik olarak `assets/web/` altına kopyalanır
   (`dist/index.html` yoksa derleme açık bir hata mesajıyla durur).
3. Android Studio → **Open** → depo içindeki `android/` klasörünü seçin.
   Studio `android/local.properties` dosyasını kendisi yazar; yazmazsa elle oluşturun:
   ```
   sdk.dir=/Users/<kullanıcı>/Library/Android/sdk
   ```
4. Gradle eşitlemesi bitince terminalden ya da Studio'dan:
   ```
   cd android
   ./gradlew :obd-core:test          # çekirdek testleri
   ./gradlew :app:assembleDebug      # APK: app/build/outputs/apk/debug/app-debug.apk
   ```
   Studio JDK'sı (Settings → Build Tools → Gradle → Gradle JDK) 17 ya da 21 olmalı.

## Kafa ünitesine kurma
**A) USB + adb**
1. Ünitede Ayarlar → Cihaz hakkında → "Derleme numarası"na 7 kez dokunun → Geliştirici seçenekleri → **USB hata ayıklama** açık.
2. MacBook'tan: `adb devices` (ünite görünmeli, ekranda izin sorusunu onaylayın) → `adb install -r app/build/outputs/apk/debug/app-debug.apk`
   (Wi-Fi üzerinden: `adb connect <ünite-ip>:5555`, ünite destekliyorsa.)

**B) APK dosyasıyla**
1. `app-debug.apk` dosyasını USB belleğe kopyalayın ya da ünitenin tarayıcısıyla indirin.
2. Ünitenin dosya yöneticisiyle açın; "Bilinmeyen kaynaklardan yüklemeye izin ver" sorusunu onaylayın.

## İlk açılış ve izinler
- **Bluetooth** (Android 12+), **bildirim** (13+) ve **konum** izinleri ilk açılışta sorulur; **mikrofon** ilk sesli komutta.
- **Medya kontrolü** için: Ayarlar → Uygulamalar → Özel erişim → **Bildirim erişimi** → *Kabin medya kontrolü* açık
  (arayüz bu ekranı `openMediaAccessSettings()` ile açabilir). İzin yoksa çal/duraklat yine medya tuşu olarak gönderilir.
- **OBD adaptörü**: önce ünitenin Bluetooth ayarlarından adaptörü eşleştirin (PIN çoğunlukla `1234` ya da `0000`),
  sonra arayüzde adaptörü seçin (`obdDevices()` → `obdSelectDevice(adres)`) ve bağlantıyı başlatın (`obdStart()`).
  Yalnızca **Bluetooth Classic (SPP)** adaptörler desteklenir; BLE adaptörler bu yoldan bağlanmaz.

## Varsayılan ana ekran yapma ve geri dönme
- Kurulumdan sonra ünitenin **Ana ekran (Home)** tuşuna basın; "Hangi uygulamayla?" sorusunda **Kabin** → **Her zaman**.
- Soru gelmezse: Ayarlar → Uygulamalar → **Varsayılan uygulamalar** → **Ana ekran uygulaması** → Kabin.
  (Bazı ünitelerde bu menü yoktur ya da üretici launcher'ı kilitlidir: **doğrulanacak**, bkz. `docs/DONANIM_KONTROL.md`.)
- **Eski launcher'a geri dönüş:** aynı menüden ünitenin kendi ana ekranını seçin. Menüye ulaşılamıyorsa
  Ayarlar → Uygulamalar → Kabin → **Varsayılan olarak aç → Varsayılanları temizle**, ya da Kabin'i kaldırın
  (`adb uninstall app.kabin.shell`). Kabin ünitenin hiçbir uygulamasını değiştirmez veya devre dışı bırakmaz.
- Kabin'de geri tuşu ana ekrandan çıkmaz; ünitenin uygulamaları Kabin'in **Uygulamalar** ekranından açılır.

## Bilinen eksikler / doğrulanacaklar
- `:app` hiç gerçek AGP ile derlenmedi; ilk derlemede küçük düzeltmeler gerekebilir.
- Yandex Navigasyon'un `yandexnavi://map_search?text=` şeması: yeni sürümlerde imzalı istek isteyebilir — **doğrulanacak**;
  olmazsa `geo:` geri dönüşü kullanılır.
- `ignition` olayı yok (ünitenin ACC yayını **doğrulanacak**).
- OBD örnekleri henüz cihazda SQLite'a yazılmıyor (Aşama 2).
- 2014 Juke 1.5 dCi'nin protokolü (CAN mı K-line mı) **doğrulanacak**; `Elm327Session` `ATDPN` ile algılar,
  arıza kodu çözümü CAN dışı biçimi de destekler.
