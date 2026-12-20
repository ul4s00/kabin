# Kabin

2014 Nissan Juke 1.5 dCi için modüler, yapay zekâ destekli akıllı multimedya sistemi.
Bu depo şu an **Aşama 0**: donanımdan bağımsız, simülasyon verileriyle çalışan etkileşimli prototip.

> Belgeler: [Fizibilite](docs/FIZIBILITE.md) · [Mimari ve teknoloji yığını](docs/MIMARI.md) · [Yol haritası](docs/YOL_HARITASI.md) · [Donanım kontrol listesi](docs/DONANIM_KONTROL.md)

## Çalıştırma
```bash
npm install
npm run dev        # http://localhost:5180 (aynı ağdaki ünite/telefon: http://<ip>:5180)
npm run check      # tip kontrolü + birim testleri + üretim derlemesi
```

Adres seçenekleri: `?skipboot` · `?scenario=idle|city|highway|mixed|overheat` · `?screen=vehicle` · `?sim` (simülasyon paneli açık) · `?theme=day|night` · `?source=sim` (Android kabuğunda bile simülasyon)

Platform kendiliğinden seçilir: `window.KabinAndroid` (köprü sürümü 1) varsa Android köprüsü + gerçek OBD (**GERÇEK VERİ**), yoksa tarayıcı taklidi + simülasyon (**SİMÜLASYON**). Ayrıntı: [Android köprüsü](docs/ANDROID_KOPRU.md), [Sunucu API](docs/API.md).

Sağ üstteki **SİMÜLASYON** etiketine dokununca senaryo, zaman hızı (1×/5×/20×), kontak ve sanal arıza paneli açılır.

## Ne var
- **Ana ekran:** hız/devir, döndürülebilir 3B araç, medya, navigasyon kısayolları, motor ve yolculuk kartları. *Düzenle* ile sıralama/gizleme (yalnızca park hâlinde).
- **Araç:** sürükleyerek döndürülen 3B araç üzerinde canlı sensör etiketleri, devir/hız göstergeleri, tüm sensörler (desteklenmeyenler açıkça belirtilir).
- **Yolculuk:** canlı yolculuk, geçmiş, depo doldurma ile yakıt kalibrasyonu.
- **Arıza:** kayıtlı/bekleyen kodlar, Türkçe açıklama ve önem derecesi. Silme yok (salt-okunur).
- **Bakım:** kilometre ve tarih bazlı takvim.
- **Uygulamalar:** ünitenin kendi uygulamaları + yüklü uygulamalar.
- **Asistan:** soldaki mikrofon düğmesi. Ses tanıma yoksa hazır komutlar; park hâlinde yazı. Çevrimdışı çalışır.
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
tests/          Vitest birim testleri
docs/           Fizibilite, mimari, yol haritası, donanım kontrolü
```

## Kurallar
- Gerçek ve simülasyon verisi asla karışmaz (`origin`, ayrı depolama alanları, görünür etiket).
- Araca yalnızca okuma komutu gider (`src/core/obd/readOnlyGuard.ts`).
- API anahtarı istemcide yok; AI istekleri sunucudan geçer.
- Her değişiklikten sonra `npm run check`.
