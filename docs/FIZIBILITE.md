# Kabin — Teknik fizibilite

Araç: 2014 Nissan Juke 1.5 dCi (Renault K9K dizel, 6 ileri manuel), sonradan takılmış Android multimedya.
Değerlendirme ölçeği: **Yüksek** = bilinen yöntemlerle yapılır · **Orta** = donanıma bağlı, denenmeli · **Düşük** = büyük belirsizlik.

| Modül | Fizibilite | Ana risk | Nasıl azaltılır |
|---|---|---|---|
| Özel launcher | Yüksek | Ünitenin fabrika launcher'ına bağlı özel işlevler (direksiyon tuşu, geri görüş) | Launcher sadece "varsayılan ana ekran" olur; hiçbir sistem uygulamasını değiştirmez, tek dokunuşla eskisine dönülür |
| 3B araç görseli | Yüksek | Zayıf GPU | Canvas 2D çizici (WebGL gerekmez), görünmezken çizmez — 6× yavaşlatılmış CPU'da 60 fps ölçüldü |
| OBD canlı veri | Yüksek | Ucuz ELM327 klonları | Kaliteli adaptör (aşağıda) |
| Arıza kodu okuma | Yüksek | Renault'ya özel kodlar genel OBD'de görünmez | Genel P/C/B/U kodları okunur; üreticiye özel olanlar "doğrula" diye işaretlenir |
| Yakıt tüketimi | Orta | K9K büyük ihtimalle PID 5E (yakıt debisi) vermez | Hava akışından dizel modeli + depo doldurma kalibrasyonu (±%5–10 hedef) |
| Kilometre / yakıt seviyesi | Düşük | Standart OBD'de güvenilir değil | Kilometre bir kez elle girilir, yolculuklar eklenir |
| Türkçe sesli asistan | Orta | Ünitede Google servisleri / Türkçe ses paketi olmayabilir | Bas-konuş + çevrimdışı kurallar (hazır); çevrimdışı tanıma için Vosk Türkçe modeli denenecek |
| Mikrofon | Orta | Mevcut mikrofon bozuk, USB ses girişi ünitede yönlendirilmeyebilir | Önce basit testler (aşağıda), sonra USB mikrofon |
| iPhone entegrasyonu | Yüksek | iOS arka plan kısıtları | Önce PWA; park konumu için iOS Kestirmeler otomasyonu |
| Sunucu | Yüksek | Ev ağına dışarıdan erişim | Tailscale (WireGuard): port açmadan, uçtan uca şifreli |
| Uzaktan güncelleme | Yüksek (arayüz) / Orta (APK) | Root olmadan APK sessiz kurulmaz | Arayüz paketi sunucudan indirilir; APK güncellemesi kullanıcı onayıyla kurulur |

## Önemli bulgular

### 1. Kafa ünitesi
- Juke için satılan sonradan takma üniteler çoğunlukla Android 10–13, 2–4 GB RAM, MTK / UNISOC (UIS7862) / Allwinner T3 işlemcilidir — **ama bu varsayım değil, doğrulanmalı.** Bkz. `DONANIM_KONTROL.md`.
- Launcher için root gerekmez: Android'de `HOME` kategorisine sahip uygulama "varsayılan ana ekran" seçilebilir.
- Geri görüş kamerası ve direksiyon tuşları genellikle ünitenin MCU'su (ayrı mikrodenetleyici) tarafından yönetilir; launcher değişince bozulmaz. Yine de Aşama 1'de ilk iş bu test edilir.
- Bazı üniteler arka plandaki uygulamaları agresif kapatır. OBD kaydı Android tarafında **ön plan servisi** olarak çalışacak ve ünitenin "uyku/uygulama koruma" listesine eklenecek.

### 2. OBD ve dizel motor
- 2014 Juke dCi: ISO 15765-4 CAN. Standart Mod 01 PID'lerinden devir, hız, su sıcaklığı, emme havası, MAF, MAP (turbo), yük, gaz pedalı beklenir. Hangi PID'lerin desteklendiği bağlanınca `0100/0120/0140` ile öğrenilir (kod hazır: `decodeSupportedPids`).
- **Adaptör:** Ucuz "v2.1" ELM327 klonları dizel CAN'da sık kopar. Önerim: **vLinker MC+** (Bluetooth Classic + BLE; hem Android hem iPhone ile çalışır, otomatik uyku) ya da **OBDLink MX+**. Sürekli takılı kalacağı için uyku modu önemli (akü).
- **Salt-okunur güvence kodda:** Adaptöre giden her komut `readOnlyGuard.ts` izin listesinden geçer. Mod 04 (kod silme), 08, UDS 10/11/14/27/2E/2F/31/34/3B/3D ve fiziksel adresleme (`ATSH`) reddedilir. 30 testle doğrulandı.

### 3. Dizel yakıt tüketimi
- Benzinlide yakıt ≈ MAF / 14,7. Dizelde hava/yakıt oranı sabit değildir (rölantide ~60:1, tam yükte ~19:1).
- Kabin yükü kullanarak oranı tahmin eder; simülasyonda bu yöntem gerçeğe göre ±%20 sapıyor. **Depo doldurma kalibrasyonu** (alınan litre / tahmin) bu sapmayı birkaç dolumda kapatır.
- Araç PID 5E verirse otomatik olarak o kullanılır.

### 4. Mikrofon seçenekleri (öneri sırasıyla)
1. **Önce ucuz kontroller:** Ünitenin arkasında genellikle ayrı bir "MIC" girişi ve kabloyla gelen harici bir mikrofon vardır. "Çalışmıyor" çoğu zaman takılı olmayan/gevşek fiş ya da ayarlarda "dahili/harici mikrofon" seçimidir. Ayrıca mikrofon bazen yalnızca Bluetooth telefon modülüne bağlıdır, Android uygulamalarına değil.
2. **USB mikrofon (önerilen):** Android USB ses sınıfını destekler, fakat bazı ünitelerin ses katmanı (HAL) USB girişini uygulamalara yönlendirmez. 150–300 TL'lik bir USB mini mikrofonla bir ses kaydedici uygulamada denenmeli. Çalışırsa en güvenilir yol budur.
3. **iPhone mikrofonu (yedek):** Yerel ağ üzerinden ses akışı yapılabilir, ancak iOS'ta Safari/PWA ekran kapalıyken mikrofonu tutamaz; arka planda çalışması için Xcode ile derlenen yerel bir iOS uygulaması gerekir (ücretsiz hesapla 7 günde bir yeniden imzalama ya da yıllık geliştirici üyeliği). Gecikme ~150–300 ms.
4. **Gürültü:** Dizel motor ve yol gürültüsü için bas-konuş (push-to-talk) sürekli dinlemeden çok daha güvenilirdir. Android'in `NoiseSuppressor`/`AutomaticGainControl` efektleri varsa açılır; yoksa sunucuda RNNoise uygulanabilir.
5. **Sesli uyandırma ("Hey Kabin"):** Mümkün ama en son aşamada; düşük donanımda sürekli dinleme işlemci ve yanlış tetikleme maliyeti getirir. Direksiyondaki bir tuşu bas-konuşa atamak (ünite tuş öğrenmeyi destekliyorsa) daha pratik.

### 5. iPhone
- **Park konumu için en güvenilir yol:** iOS Kestirmeler → Otomasyon → "Araç Bluetooth'undan ayrılınca" → konumu al → sunucuya gönder. Uygulama yazmadan iPhone'un GPS'iyle çalışır (tetikleyicinin otomatik çalışması iOS sürümüne bağlı; kurulumda doğrulanacak).
- Araç verisi, yolculuk ve bakım: sunucudan servis edilen PWA (ana ekrana eklenir). Gerekirse ileride yerel uygulama.

### 6. Sunucu (ulas-server)
- Tailscale ile kafa ünitesi, iPhone ve sunucu aynı özel ağda olur; modem portu açılmaz.
- AI API anahtarları **yalnızca sunucuda** durur. Cihazlar sunucuya cihaza özel, iptal edilebilir jetonla bağlanır.
- İnternet yokken ünite tamamen çalışır (veri yerelde, asistan çevrimdışı kurallarla); bağlantı gelince senkronize edilir.

## Sonuç
Proje, root veya özel ROM gerektirmeden yapılabilir. En büyük iki belirsizlik **kafa ünitesinin donanımı** ve **mikrofon yolu**; ikisi de birkaç basit testle netleşir (`DONANIM_KONTROL.md`). Yakıt tüketimi tahmini ve kilometre gibi sınırlar dizel/OBD doğasından gelir ve tasarımda dürüstçe gösterilir.
