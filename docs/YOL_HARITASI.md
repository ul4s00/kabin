# Kabin — Geliştirme aşamaları

Her aşamanın sonunda: `npm run check` (tip + birim testi + derleme) yeşil, tarayıcı/cihaz testi yapılmış, Git'e işlenmiş.

## Aşama 0 — Simülasyonlu prototip ✅ (bu teslim)
- [x] Fizibilite, teknoloji yığını, mimari, yol haritası
- [x] Çekirdek: veri tipleri, salt-okunur OBD izin listesi, PID ve arıza kodu çözümleme
- [x] Fizik tabanlı simülasyon (6 ileri, dizel, turbo, ısınma, 5 senaryo, sanal arıza)
- [x] Yolculuk bilgisayarı, dizel yakıt tahmini + depo kalibrasyonu, yolculuk geçmişi
- [x] Bakım takvimi, sürüş kilidi, uyarılar (hararet, şarj)
- [x] Çevrimdışı Türkçe asistan (hafıza, navigasyon, medya, tema, araç yorumlama) + sunucu sağlayıcısı arayüzü
- [x] Launcher arayüzü: açılış animasyonu, özelleştirilebilir ana ekran, gündüz/gece, 3B araç, göstergeler, 7 ekran
- [x] 57 birim testi; Playwright ile 1024×600 / 1280×720 akış testleri; 6× yavaş CPU'da 60 fps

## Aşama 0.5 — Donanım keşfi (Ulaş + birlikte)
- [ ] `DONANIM_KONTROL.md` listesini doldur
- [ ] Prototipi ünitenin tarayıcısında aç, akıcılığı ölç
- [ ] Mikrofon testleri; gerekirse USB mikrofon dene
- [ ] OBD adaptörü seçimi/alımı; bir OBD uygulamasıyla desteklenen PID listesini çıkar
- **Çıkış ölçütü:** Android sürümü, WebView sürümü, mikrofon yolu ve adaptör kesin.

## Aşama 1 — Android kabuğu (launcher)
- [ ] Kotlin projesi (`android/`), HOME launcher, tam ekran WebView, arayüz paketini APK içinden yükleme
- [ ] `KabinAndroid` köprüsü: uygulama listesi/açma, navigasyon intent'leri (Yandex Navigasyon, Haritalar, Waze), medya kontrolü (NotificationListener izni)
- [ ] Geri görüş, direksiyon tuşları, radyo ve BT telefonun bozulmadığının testi
- [ ] Gündüz/gece: far sinyali veya ünite gece modu yayını (varsa), yoksa gün batımı hesabı
- **Test:** Ünitede 1 hafta günlük kullanım; eski launcher'a dönüş adımı yazılı.

## Aşama 2 — Gerçek OBD
- [ ] `ObdService` (ön plan servisi): BT SPP bağlantı, ELM327 başlatma, PID keşfi, dönüşümlü sorgu, yeniden bağlanma
- [ ] Kotlin tarafında aynı salt-okunur izin listesi + birim testi
- [ ] Kontak açık/kapalı algılama → yolculuk başı/sonu; örnekleri SQLite'a yazma
- [ ] `AndroidObdSource` (origin `real`); arayüzde "GERÇEK VERİ" etiketi
- [ ] İlk gerçek sürüşlerle simülasyonun ve yakıt modelinin karşılaştırılması
- **Test:** Kayıtlı bir sürüş verisini tekrar oynatarak (replay) regresyon testi.

## Aşama 3 — Sunucu
- [ ] Tailscale: sunucu + ünite + iPhone
- [ ] Fastify servisi, SQLite, cihaz jetonları, systemd, günlük yedek
- [ ] `/v1/assistant`: AI ağ geçidi, istek sınırı, kişisel hafıza bağlamı
- [ ] Eşitleme (çevrimdışı kuyruk, çakışma kuralı: cihaz kazanır)
- [ ] Uzaktan güncelleme: arayüz paketi (imza/sha256 doğrulamalı), APK bildirimi

## Aşama 4 — Ses
- [ ] Seçilen mikrofon yolu + bas-konuş (ekran düğmesi, mümkünse direksiyon tuşu)
- [ ] Çevrimdışı Türkçe tanıma denemesi (Vosk), çevrimiçi daha iyi tanıma (sunucu)
- [ ] Türkçe TTS sesi; sürüşte kısa yanıt kuralı
- [ ] (İsteğe bağlı) uyandırma kelimesi

## Aşama 5 — iPhone
- [ ] PWA: araç durumu, son park konumu, yolculuklar, bakım
- [ ] Kestirmeler otomasyonu ile park konumu
- [x] PWA Asistan sekmesi: sesle/yazarak sor, yanıtı kafa ünitesinde seslendir (arızalı ünite mikrofonunun yerine)
- [ ] (İsteğe bağlı) iPhone mikrofon köprüsü için yerel uygulama

## Aşama 6 — Cilalama
- [ ] Daha ayrıntılı 3B model (istenirse), bildirim merkezi, istatistik grafikleri, tema ince ayarları
