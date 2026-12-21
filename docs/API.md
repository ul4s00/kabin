# Sunucu API (v1)

Tipler: `src/shared/api.ts` (tek kaynak). Taban adres: `https://<ulas-server>.<tailnet>.ts.net` (Tailscale serve, HTTPS 443 → yerel 8787) ya da sunucunun kendisinde `http://127.0.0.1:8787`. Kurulum: [SUNUCU.md](SUNUCU.md).

| Yöntem | Yol | Kim | Gövde → Yanıt |
|---|---|---|---|
| GET | `/v1/health` | herkes | → `HealthResponse` |
| GET | `/v1/me` | cihaz | → `DeviceInfo` |
| POST | `/v1/snapshot` | ünite | `VehicleSnapshot` → 204 |
| GET | `/v1/snapshot?origin=` | cihaz | → `VehicleSnapshot` / 404 |
| POST | `/v1/sync/trips` | ünite | `TripSyncRequest` → `TripSyncResponse` |
| GET | `/v1/trips?origin=&limit=&before=` | cihaz | → `TripListResponse` |
| PUT | `/v1/maintenance` | ünite | `MaintenanceState` (updatedAt hariç) → 204 |
| GET | `/v1/maintenance?origin=` | cihaz | → `MaintenanceState` / 404 |
| POST | `/v1/park` | ünite, telefon, kestirme | `ParkLocation` → 204 |
| GET | `/v1/park` · `/v1/park/history?limit=` | cihaz | → `ParkLocation` / `{ items }` |
| POST | `/v1/assistant` | ünite, telefon | `AssistantRequest` → `AssistantResponse` |
| POST | `/v1/assistant/relay` | telefon | `RelayRequest` → 202 `RelayAccepted` |
| GET | `/v1/assistant/relay?after=` | ünite | → `RelayListResponse` |
| GET | `/v1/assistant/relay/<id>` | telefon (gönderen) | → `RelayStatus` / 404 |
| GET | `/v1/update/web` | ünite | → `WebUpdate` / 204 |
| GET | `/v1/update/web/files/kabin-web-X.Y.Z.zip` | ünite | → paket dosyası (`WebUpdate.url`) |
| GET | `/app/…` | herkes | iPhone PWA statik dosyaları |

Kurallar
- Kimlik: `Authorization: Bearer <jeton>`; hatalı/iptal edilmiş jeton → 401 `{ error: "unauthorized" }`.
- Gövde en fazla 256 KB; JSON değilse 400. Bilinmeyen alanlar yok sayılır, eksik/yanlış tipte zorunlu alan → 400 `{ error: "invalid", message }`.
- `origin` her zaman `real` ya da `sim`; sunucu iki kaynağı ayrı tablolarda/sütunlarda tutar ve sorguda karıştırmaz.
- CORS: izin verilen kökenler ayarla belirlenir (varsayılan: `https://appassets.androidplatform.net`, sunucunun kendi kökeni ve geliştirmede `http://localhost:5180` (ünite) ve `http://localhost:5190` (telefon)).

Uygulama ayrıntıları (sunucu: `server/src`)
- Kim sütunu jetonun türüdür (`headunit` = ünite, `phone` = telefon, `shortcut` = kestirme); "cihaz" = herhangi bir geçerli jeton. Tür uymazsa 403 `{ error: "forbidden" }`.
- `GET /v1/snapshot`, `/v1/trips`, `/v1/maintenance` için `?origin=real|sim` **zorunludur** (yoksa 400); iki kaynak tek yanıtta asla birlikte dönmez.
- `POST /v1/snapshot`: aynı kaynakta daha eski `at` değerli örnek yenisinin üzerine yazmaz.
- `POST /v1/sync/trips`: en fazla 500 kayıt; bir kayıt bozuksa istek bütünüyle reddedilir. Var olan `id` değişmez (`duplicates` sayılır).
- `GET /v1/trips`: `limit` 1–200 (varsayılan 50), `before` = `startedAt` (ms) üst sınırı (hariç); yeniden eskiye sıralı.
- `POST /v1/park`: `at`, `accuracyM`, `source`, `note` isteğe bağlı (Kestirmeler için). `at` yoksa sunucu zamanı, `source` yoksa jetonun türü.
- `POST /v1/assistant`: `vehicle` ve `memory` gönderilmeyebilir (null / boş sayılır).
  - v1 ekleri (isteğe bağlı, eski istemciler etkilenmez): `origin` (`real`|`sim`) sunucunun bağlama ekleyeceği kayıtların kaynağıdır; yoksa `vehicle.origin`, o da yoksa kayıt eklenmez. Sunucu bu kaynağın son anlık durumunu (ne kadar önce alındığıyla, uyarılar, arıza kodları + Türkçe açıklama), bakım durumunu ve son yolculuğunu modele verir; diğer kaynak asla karışmaz. Yanıtta `context: { origin, snapshotAt }` döner (kayıt yoksa alan yok).
  - Sohbet belleği: cihaz başına son `KABIN_AI_HISTORY_TURNS` (varsayılan 6) soru-yanıt turu, en fazla `KABIN_AI_HISTORY_TTL_MIN` (30) dakikalık, aynı kaynakla konuşulmuş olanlar modele önceki mesajlar olarak gider (SQLite `chat_turns`). `newConversation: true` belleği sıfırlar. Hatalı yanıtlar kaydedilmez.
  - Telefondan gelen soru `driving: false` olsa da son anlık durum 2 dk'dan yeniyse ve araç ≥8 km/s gidiyorsa sürüşte sayılır (yanıt 1–2 cümle). Hatalar: 503 `ai_not_configured` (anahtar yok), 429 `rate_limited` + `Retry-After` (cihaz başına dakikalık sınır), 504 `ai_timeout`, 502 `ai_error`, 503 `ai_busy`. İstemci 2xx dışında çevrimdışı asistana döner.
- `/v1/assistant/relay` (kafa ünitesinde seslendirme; ünitenin mikrofonu arızalı olduğu için soru iPhone'dan sorulur, yanıt ünitede okunur):
  - `POST` gövdesi `{ text (1–600), question? (≤300) }` → 202 `{ id, expiresAt }`. İleti `KABIN_RELAY_TTL_S` (120) sn yaşar; cihaz başına dakikada `KABIN_RELAY_PER_MIN` (20) ileti (aşılırsa 429 `rate_limited`). Yapay zekâ anahtarı gerekmez.
  - `GET ?after=<imleç>` (ünite, kısa yoklama): imleçten sonraki süresi dolmamış iletiler (en fazla 10) ve yeni `cursor`. Dönen iletiler teslim edildi işaretlenir. Ünite `cursor`'u saklar; yanıt kaybolursa aynı imleçle aynı iletiler yeniden alınır. İmleç sunucudaki en büyük kimlikten büyükse (veritabanı sıfırlanmış) baştan okunur.
  - `GET /v1/assistant/relay/<id>`: yalnızca gönderen telefon; `{ id, deliveredAt, expiresAt }`.
- `GET /v1/update/web`: `KABIN_RELEASES_DIR` içindeki en yüksek sürümlü `kabin-web-X.Y.Z.zip`; `url` sunucuya göre görelidir.
- `/app/…`: uzantısız ve bulunamayan yollar `index.html`'e düşer; kök dışına çıkan yollar ve gizli dosyalar 404.
- Diğer hata kodları: 404 `not_found`, 405 `method_not_allowed`, 413 `too_large`, 403 `cors_denied`, 500 `internal`.
