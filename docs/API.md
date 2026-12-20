# Sunucu API (v1)

Tipler: `src/shared/api.ts` (tek kaynak). Taban adres: `https://<ulas-server>.<tailnet>.ts.net:8787` (Tailscale) ya da yerel ağda `http://<ip>:8787`.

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
| GET | `/app/…` | herkes | iPhone PWA statik dosyaları |

Kurallar
- Kimlik: `Authorization: Bearer <jeton>`; hatalı/iptal edilmiş jeton → 401 `{ error: "unauthorized" }`.
- Gövde en fazla 256 KB; JSON değilse 400. Bilinmeyen alanlar yok sayılır, eksik/yanlış tipte zorunlu alan → 400 `{ error: "invalid", message }`.
- `origin` her zaman `real` ya da `sim`; sunucu iki kaynağı ayrı tablolarda/sütunlarda tutar ve sorguda karıştırmaz.
- CORS: izin verilen kökenler ayarla belirlenir (varsayılan: `https://appassets.androidplatform.net`, sunucunun kendi kökeni ve geliştirmede `http://localhost:5180`).
