# Donanım kontrol listesi (Aşama 0.5)

Bu bilgiler gelince Android kabuğunun hedef sürümü ve mikrofon yolu kesinleşir. Her madde için ekran görüntüsü yeterli.

## Kafa ünitesi
- [ ] **Ayarlar → Sistem / Cihaz hakkında:** Android sürümü, model, işlemci (CPU), RAM, depolama, ekran çözünürlüğü
- [ ] **MCU sürümü** (aynı ekranda ya da "Fabrika ayarları"nda; kod genelde `1234` / `8888` / `0000`)
- [ ] Google Play Store var mı, giriş yapılabiliyor mu?
- [ ] **Android System WebView** sürümü: Ayarlar → Uygulamalar → (sistem uygulamalarını göster) → Android System WebView
- [ ] İnternet nasıl geliyor: iPhone hotspot'u mu, ünitede SIM mi, Wi-Fi mı?
- [ ] Varsayılan ana ekran değiştirilebiliyor mu? (Ayarlar → Uygulamalar → Varsayılan uygulamalar → Ana ekran)

## Prototipi ünitede deneme
1. MacBook'ta: `cd kabin && npm install && npm run dev`
2. Ünite ile MacBook aynı Wi-Fi'de (ya da ikisi de iPhone hotspot'unda) olsun.
3. Ünitenin tarayıcısında `http://<macbook-ip>:5180` aç.
4. Not et: açılış süresi, Araç ekranında 3B görselin akıcılığı, sağ üstteki SİMÜLASYON → panelde fps değeri.

## Mikrofon
- [ ] Ünitenin arkasında "MIC" etiketli giriş ve kablolu mikrofon var mı, takılı mı?
- [ ] Ayarlarda "dahili/harici mikrofon" seçimi var mı?
- [ ] Bluetooth ile telefon görüşmesinde karşı taraf sesinizi duyuyor mu? (Duyuyorsa mikrofon donanımı çalışıyor, sorun yönlendirmede)
- [ ] Bir ses kaydedici uygulama ile kayıt yapılabiliyor mu?
- [ ] (Varsa) USB mikrofon takınca aynı kayıt uygulamasında ses geliyor mu?

## OBD
- [ ] Elinde adaptör var mı? Varsa marka/model, Bluetooth Classic mi BLE mi?
- [ ] Bir OBD uygulamasıyla (ör. Car Scanner) bağlanınca hangi sensörler görünüyor? (Desteklenen PID listesinin ekran görüntüsü çok işe yarar)
