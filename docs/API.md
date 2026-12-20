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
- `POST /v1/assistant`: `vehicle` ve `memory` gönderilmeyebilir (null / boş sayılır). Hatalar: 503 `ai_not_configured` (anahtar yok), 429 `rate_limited` + `Retry-After` (cihaz başına dakikalık sınır), 504 `ai_timeout`, 502 `ai_error`, 503 `ai_busy`. İstemci 2xx dışında çevrimdışı asistana döner.
- `GET /v1/update/web`: `KABIN_RELEASES_DIR` içindeki en yüksek sürümlü `kabin-web-X.Y.Z.zip`; `url` sunucuya göre görelidir.
- `/app/…`: uzantısız ve bulunamayan yollar `index.html`'e düşer; kök dışına çıkan yollar ve gizli dosyalar 404.
- Diğer hata kodları: 404 `not_found`, 405 `method_not_allowed`, 413 `too_large`, 403 `cors_denied`, 500 `internal`.
