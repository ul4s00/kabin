# iPhone: Kabin uygulaması ve Kestirmeler ile park konumu

Bu belge iki şeyi anlatır:
1. Kabin telefon uygulamasını (PWA) ana ekrana eklemek ve sunucuyla eşleştirmek.
2. iOS **Kestirmeler** ile, araçtan inince (Bluetooth ya da CarPlay bağlantısı kesilince) konumu
   otomatik olarak sunucuya göndermek (`POST /v1/park`, `source: "shortcut"`).

> **Doğrulanacak:** Menü adları ve otomasyonun "sormadan çalışma" davranışı iOS sürümüne göre
> değişir. Aşağıdaki adımlar iOS 17/18 menülerine göre yazıldı; iOS 16 ve öncesinde bazı
> seçenekler farklı yerde ya da hiç olmayabilir. Gerçek telefonda bir kez denenip bu belge
> güncellenmeli.

## 0. Ön koşullar
- Kabin sunucusu çalışıyor ve iPhone ona ulaşabiliyor (Tailscale açık ya da aynı yerel ağ).
- Sunucuda iki ayrı cihaz jetonu üretildi:
  - **telefon** jetonu (`kind: phone`) → PWA için,
  - **kestirme** jetonu (`kind: shortcut`) → Kestirmeler otomasyonu için.
  Ayrı jeton, biri sızarsa yalnızca onu iptal edebilmek içindir. Jetonu kimseyle paylaşma,
  ekran görüntüsüne koyma.

## 1. Uygulamayı ana ekrana ekleme (PWA)
1. iPhone'da **Safari** ile `https://<sunucu>.<tailnet>.ts.net:8787/app/` adresini aç
   (yerel ağda `http://<sunucu-ip>:8787/app/`).
2. Alttaki **Paylaş** düğmesine dokun (kutudan çıkan ok).
3. **Ana Ekrana Ekle**'yi seç. Ad "Kabin" kalsın, **Ekle**'ye dokun.
4. Ana ekrandaki **Kabin** simgesinden aç. İlk açılışta **Ayarlar** sekmesi gelir:
   - *Sunucu adresi*: `/app/` altından açtıysan otomatik dolar; değilse elle yaz.
   - *Cihaz jetonu*: telefon jetonunu yapıştır.
   - **Bağlantıyı dene** → "Bağlandı: <cihaz adı> (telefon)" görmelisin.

Notlar
- Ana ekrandan açılan uygulamanın kayıtları (eşleştirme, önbellek) Safari sekmesinden
  ayrıdır. Eşleştirmeyi ana ekran uygulamasında yap.
- Ağ yokken uygulama açılır ve son bilinen veriyi "Çevrimdışı · son güncelleme ss:dd"
  etiketiyle gösterir. API yanıtları service worker'da önbelleğe alınmaz.
- iOS, uzun süre açılmayan ana ekran uygulamalarının yerel verisini silebilir; o durumda
  yeniden eşleştirmek gerekir (doğrulanacak: iOS'un temizleme süresi belgelenmemiş).
- **Konum izni:** "Buraya park ettim" ve "Uzaklığı göster" ilk kullanımda konum izni ister.
  Reddedersen Ayarlar › Gizlilik ve Güvenlik › Konum Servisleri › Safari Web Siteleri
  üzerinden açabilirsin (menü adı sürüme göre değişebilir).

## 2. Kestirme: araçtan inince park konumunu gönder

### 2.1 Otomasyonu oluştur
1. **Kestirmeler** uygulamasını aç → alttan **Otomasyon** → sağ üst **+** (ya da
   "Yeni Otomasyon").
2. Tetikleyici seç:
   - Araç Bluetooth'u varsa: **Bluetooth** → aracın multimedya/ünite cihazını seç →
     **Bağlantısı Kesildiğinde**.
   - CarPlay kullanıyorsan: **CarPlay** → **Bağlantısı Kesildiğinde**.
   - Kafa ünitesi Kabin'e geçince Bluetooth adı değişebilir; adı ünite kurulduktan sonra
     kontrol et (doğrulanacak).
3. **Hemen Çalıştır**'ı seç ve **Çalıştırıldığında Bildir**'i kapat (iOS 17+). iOS 16'da
   "Çalıştırmadan Önce Sor" anahtarını kapat; bazı tetikleyicilerde iOS yine de bildirim
   gösterebilir (doğrulanacak).

### 2.2 Eylemleri ekle
1. **Geçerli Konumu Al** (Konum › Geçerli Konumu Al). İlk çalıştırmada Kestirmeler'e konum
   izni ver ("Uygulamayı Kullanırken" yeterli olmayabilir; otomasyon arka planda çalıştığı için
   gerekirse "Her Zaman").
2. **URL İçeriğini Al** (Web › URL İçeriğini Al):
   - URL: `https://<sunucu>.<tailnet>.ts.net:8787/v1/park`
   - Yöntem: **POST**
   - Başlıklar:
     - `Authorization` = `Bearer <kestirme jetonu>`
     - `Content-Type` = `application/json`
   - İstek Gövdesi: **JSON**, alanlar:
     | Anahtar | Tür | Değer |
     |---|---|---|
     | `lat` | Sayı | *Geçerli Konum* değişkeni → **Enlem** |
     | `lon` | Sayı | *Geçerli Konum* değişkeni → **Boylam** |
     | `source` | Metin | `shortcut` |

     Değişkeni seçtikten sonra üzerine dokunup **Enlem/Boylam** alt özelliğini seç; doğrudan
     konumu koyarsan metin olarak gider ve sunucu 400 döner.
   - `at` göndermeye gerek yok; sunucu kendi saatini kullanır. `accuracyM` isteğe bağlıdır.
3. (İsteğe bağlı) **Bildirim Göster**: "Park konumu kaydedildi".

### 2.3 Dene
- Otomasyonu düzenleme ekranında bir kez elle çalıştır (▶︎).
- Kabin uygulamasında **Park** sekmesini yenile: kaynak "Kestirme" olarak görünmeli.
- Sunucu 401 dönüyorsa jeton yanlış ya da iptal edilmiş; 400 dönüyorsa `lat/lon` sayı
  değil (bkz. 2.2).

### 2.4 Bilinen sınırlar
- Tailscale VPN iPhone'da kapalıysa ve sunucu yalnızca tailnet'te ise istek başarısız olur;
  Kestirmeler genelde sessizce başarısız olur. Bu durumda park konumu kafa ünitesinden
  (kontak kapanınca) gelir.
- Bluetooth bağlantısı bazen araç durmadan kopar (örneğin telefonu başka cihaza bağlayınca);
  o anki konum gönderilir. Son kayıt her zaman en yenisidir, geçmiş Park sekmesinde durur.
- Konum doğruluğu kapalı otoparkta düşer (±50 m ve üzeri olabilir).

## 3. Kestirmenin gönderdiği istek (başvuru)
```http
POST /v1/park HTTP/1.1
Host: <sunucu>.<tailnet>.ts.net:8787
Authorization: Bearer <kestirme jetonu>
Content-Type: application/json

{"lat": 40.98862, "lon": 29.02705, "source": "shortcut"}
```
Yanıt: `204 No Content`. Gövde tipi: `ParkLocation` (`src/shared/api.ts`).
