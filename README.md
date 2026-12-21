# Kabin

2014 Nissan Juke 1.5 dCi için modüler, yapay zekâ destekli akıllı multimedya sistemi.
Bu depo şu an **Aşama 0**: donanımdan bağımsız, simülasyon verileriyle çalışan etkileşimli prototip.

> Belgeler: [Fizibilite](docs/FIZIBILITE.md) · [Mimari ve teknoloji yığını](docs/MIMARI.md) · [Yol haritası](docs/YOL_HARITASI.md) · [Donanım kontrol listesi](docs/DONANIM_KONTROL.md) · [Sunucu API](docs/API.md) · [Sunucu kurulumu](docs/SUNUCU.md)

## Çalıştırma
```bash
npm install
npm run dev        # http://localhost:5180 (aynı ağdaki ünite/telefon: http://<ip>:5180)
npm run check      # tip kontrolü + birim testleri + üretim derlemesi (sunucu dahil)
npm run server:dev # Kabin sunucusu: http://127.0.0.1:8787 (ayarlar: server/.env.example)
```

Adres seçenekleri: `?skipboot` · `?scenario=idle|city|highway|mixed|overheat` · `?screen=vehicle` · `?sim` (simülasyon paneli açık) · `?theme=day|night` · `?source=sim` (Android kabuğunda bile simülasyon)

Platform kendiliğinden seçilir: `window.KabinAndroid` (köprü sürümü 1) varsa Android köprüsü + gerçek OBD (**GERÇEK VERİ**), yoksa tarayıcı taklidi + simülasyon (**SİMÜLASYON**). Ayrıntı: [Android köprüsü](docs/ANDROID_KOPRU.md), [Sunucu API](docs/API.md).

Sağ üstteki **SİMÜLASYON** etiketine dokununca senaryo, zaman hızı (1×/5×/20×), kontak ve sanal arıza paneli açılır.

## Uçtan uca test
`npm run e2e` sunucuyu geçici bir veri klasörüyle, kafa ünitesini (Vite) ve iPhone PWA'yı gerçek tarayıcıda birlikte çalıştırır: eşleştirme, simülasyonla sürüş, eşitleme, telefonda görüntüleme, sim/gerçek ayrımı, iPhone asistanından kafa ünitesinde seslendirme, yetki ve yol geçişi denetimleri (~45 sn). `E2E_SHOTS=klasör` ekran görüntülerini kaydeder.

## iPhone eşlik uygulaması (PWA)
`phone/` klasöründe; sunucu bunu `/app/` altında yayınlar. Araçla doğrudan konuşmaz, sunucudaki
verileri gösterir: **Durum**, **Park** (yön/uzaklık, Apple/Google Haritalar, "Buraya park ettim"),
**Asistan** (sesle ya da yazarak sor; araç verisi soruları telefonda, diğerleri sunucudaki yapay zekâya gider;
"Ünitede seslendir" yanıtı kafa ünitesine okutur), **Yolculuklar** (tüketim grafiği), **Bakım**,
**Ayarlar** (eşleştirme, veri kaynağı).
```bash
npm run phone:dev     # http://localhost:5190/app/?demo  (sunucusuz örnek veri)
npm run phone:build   # dist-phone/ → sunucunun /app/ klasörü
node scripts/phone-smoke.cjs http://localhost:5190/app/   # iPhone 12, açık/koyu ekran görüntüleri
node scripts/phone-icons.cjs                              # simge PNG'lerini SVG'den üret
```
Kurulum ve Kestirmeler ile otomatik park konumu: [docs/IPHONE_KESTIRME.md](docs/IPHONE_KESTIRME.md).

## Ne var
- **Ana ekran:** hız/devir, döndürülebilir 3B araç, medya, navigasyon kısayolları, motor ve yolculuk kartları. *Düzenle* ile sıralama/gizleme (yalnızca park hâlinde).
- **Araç:** sürükleyerek döndürülen 3B araç üzerinde canlı sensör etiketleri, devir/hız göstergeleri, tüm sensörler (desteklenmeyenler açıkça belirtilir).
- **Yolculuk:** canlı yolculuk, geçmiş, depo doldurma ile yakıt kalibrasyonu.
- **Arıza:** kayıtlı/bekleyen kodlar, Türkçe açıklama ve önem derecesi. Silme yok (salt-okunur).
- **Bakım:** kilometre ve tarih bazlı takvim.
- **Uygulamalar:** ünitenin kendi uygulamaları + yüklü uygulamalar.
- **Asistan:** soldaki mikrofon düğmesi. Ünitenin mikrofonu arızalı olduğu için sesle komut varsayılan kapalı (Ayarlar → Asistan → *Sesle komut*); hazır komutlar, park hâlinde yazı ve iPhone'daki Asistan'dan "Ünitede seslendir". Yanıtlar köprünün TTS'iyle okunur. Çevrimdışı çalışır (arıza kodu, son yolculuk, yakıt, bakıma kalan, park yeri).
- **Sürüş kilidi:** araç hareket edince klavye, düzenleme ve formlar kapanır.
- **Sunucu eşitleme:** Ayarlar → Sunucu (adres + cihaz jetonu). Anlık durum ~30 sn'de bir, yolculuk bitince yolculuk, bakım değişince bakım, kontak kapanınca park konumu; bağlantı yokken kalıcı giden kutusunda bekler. Durum çubuğunda bulut göstergesi.
- **Otomatik tema:** ünitenin gece sinyali, yoksa konuma göre gün doğumu/batımı (varsayılan İstanbul).

## Klasörler
```
src/core/       Saf mantık (DOM yok): telemetri tipleri, OBD + izin listesi, simülasyon,
                yolculuk, yakıt, arıza kodları, bakım, asistan, sürüş kilidi, depolama
src/platform/   PlatformBridge sözleşmesi, tarayıcı taklidi, Android köprüsü ve AndroidObdSource
src/sync/       Sunucu istemcisi, kalıcı giden kutusu, eşitleme servisi
src/ui/         Kabuk, ekranlar, 3B araç (Canvas 2D), göstergeler, tema, açılış
server/         Kabin sunucusu (Node 22, node:http + node:sqlite): API, AI ağ geçidi, PWA
deploy/         systemd servis ve yedek zamanlayıcısı
tests/          Vitest birim testleri (tests/server: sunucu)
docs/           Fizibilite, mimari, yol haritası, donanım kontrolü
```

## Kurallar
- Gerçek ve simülasyon verisi asla karışmaz (`origin`, ayrı depolama alanları, görünür etiket).
- Araca yalnızca okuma komutu gider (`src/core/obd/readOnlyGuard.ts`).
- API anahtarı istemcide yok; AI istekleri sunucudan geçer.
- Her değişiklikten sonra `npm run check`.
