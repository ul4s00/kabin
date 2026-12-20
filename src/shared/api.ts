/**
 * Kabin sunucu API sözleşmesi (v1). Kafa ünitesi, iPhone PWA'sı ve sunucu bu
 * tipleri ortak kullanır. Değişiklik geriye uyumlu olmalı; kırıcı değişiklikte
 * API_VERSION artırılır ve docs/API.md güncellenir.
 *
 * Kimlik: her istek `Authorization: Bearer <cihaz jetonu>` taşır (yalnızca
 * /v1/health hariç). Jetonlar sunucuda CLI ile üretilir, veritabanında özetleri
 * (SHA-256) saklanır ve tek tek iptal edilebilir. AI API anahtarları asla
 * istemciye gitmez.
 *
 * Gerçek/simülasyon ayrımı: araç verisi taşıyan her kayıtta `origin` vardır;
 * sunucu iki kaynağı ayrı saklar ve sorgular, hiçbir zaman karıştırmaz.
 */
import type { MaintenanceItem } from '../core/maintenance/maintenance';
import type { TripRecord } from '../core/trip/TripComputer';
import type { DataOrigin, SensorValues } from '../core/types';

export const API_VERSION = 1;

export type DeviceKind = 'headunit' | 'phone' | 'shortcut';

/** GET /v1/health (kimlik gerekmez) */
export interface HealthResponse {
  ok: true;
  apiVersion: number;
  serverVersion: string;
  time: string; // ISO
}

/** GET /v1/me — jetonun ait olduğu cihaz */
export interface DeviceInfo {
  id: string;
  name: string;
  kind: DeviceKind;
  createdAt: string; // ISO
}

export interface SnapshotAlert {
  id: string;
  kind: 'info' | 'warn' | 'critical';
  text: string;
}

/**
 * POST /v1/snapshot (kafa ünitesi, ~30 sn'de bir ve önemli değişimde) → 204
 * GET  /v1/snapshot?origin=real|sim → VehicleSnapshot | 404
 */
export interface VehicleSnapshot extends SensorValues {
  at: number;               // ms epoch (örneğin alındığı an)
  origin: DataOrigin;
  connected: boolean;       // OBD bağlı mı
  ignitionOn: boolean;
  odometerKm: number | null;
  alerts: SnapshotAlert[];
  dtcs: string[];
  /** Devam eden yolculuk özeti (yoksa null) */
  trip: { startedAt: number; distanceKm: number; durationS: number; avgL100: number | null } | null;
}

/**
 * POST /v1/sync/trips { trips } → { accepted, duplicates }
 * Kayıtlar `id` ile tekilleşir (aynı kayıt iki kez gelirse yok sayılır).
 * GET /v1/trips?origin=real|sim&limit=50&before=<startedAt ms> → { trips }
 */
export interface TripSyncRequest { trips: TripRecord[] }
export interface TripSyncResponse { accepted: number; duplicates: number }
export interface TripListResponse { trips: TripRecord[] }

/**
 * PUT /v1/maintenance { origin, odometerKm, items } → 204  (tamamını değiştirir)
 * GET /v1/maintenance?origin=real|sim → MaintenanceState | 404
 */
export interface MaintenanceState {
  origin: DataOrigin;
  odometerKm: number | null;
  items: MaintenanceItem[];
  updatedAt: number;
}

/**
 * POST /v1/park → 204
 * GET  /v1/park → ParkLocation | 404 (en son)
 * GET  /v1/park/history?limit=20 → { items: ParkLocation[] }
 * Park konumu gerçek dünya bilgisidir; origin taşımaz.
 */
export interface ParkLocation {
  lat: number;
  lon: number;
  accuracyM: number | null;
  at: number;               // ms epoch; gönderilmezse sunucu zamanı
  source: 'headunit' | 'phone' | 'shortcut';
  note?: string;
}

/**
 * POST /v1/assistant → AssistantResponse
 * Sunucu modeli kendisi seçer. İstemci yalnızca soruyu ve özet bağlamı yollar.
 */
export interface AssistantRequest {
  utterance: string;
  driving: boolean;
  vehicle: { origin: DataOrigin; speedKmh: number | null; coolantC: number | null; batteryV: number | null } | null;
  memory: Record<string, string>;
  /**
   * v1 eki (isteğe bağlı): sunucunun bağlama ekleyeceği kayıtların kaynağı
   * (son anlık durum, bakım, son yolculuk). Yoksa `vehicle.origin`; o da yoksa
   * kayıt eklenmez. İki kaynak tek istekte asla karışmaz.
   */
  origin?: DataOrigin;
  /** v1 eki (isteğe bağlı): true ise bu cihazın sohbet belleği sıfırlanır (yeni konu). */
  newConversation?: boolean;
}
export interface AssistantResponse {
  text: string;
  provider: string;
  /** v1 eki: yanıta eklenen araç kaydının kaynağı ve anlık durumun zamanı (yoksa alan yok). */
  context?: AssistantContextInfo;
}
export interface AssistantContextInfo {
  origin: DataOrigin;
  /** Bağlama giren anlık durumun zamanı (ms); anlık durum yoksa null */
  snapshotAt: number | null;
}

/**
 * Kafa ünitesinde seslendirme kuyruğu (v1 eki). Kafa ünitesinin mikrofonu
 * arızalı olduğu için soru iPhone'dan sorulur, yanıt ünitede okunur.
 *
 * POST /v1/assistant/relay (telefon) RelayRequest → 202 RelayAccepted
 * GET  /v1/assistant/relay?after=<id> (ünite) → RelayListResponse
 *      `after`'dan sonraki, süresi dolmamış iletiler; dönen iletiler "alındı"
 *      işaretlenir. Ünite `cursor` değerini saklar ve sonraki yoklamada yollar.
 * GET  /v1/assistant/relay/<id> (telefon) → RelayStatus | 404
 */
export interface RelayRequest {
  /** Seslendirilecek metin (1–600 karakter) */
  text: string;
  /** Ekranda gösterilecek soru (isteğe bağlı, ≤300 karakter) */
  question?: string;
}
export interface RelayMessage {
  id: number;
  text: string;
  question: string | null;
  /** Gönderen cihazın adı (ör. "iPhone") */
  from: string;
  createdAt: number;
  expiresAt: number;
}
export interface RelayAccepted { id: number; expiresAt: number }
export interface RelayListResponse { items: RelayMessage[]; cursor: number }
export interface RelayStatus { id: number; deliveredAt: number | null; expiresAt: number }

/**
 * GET /v1/update/web → WebUpdate | 204 (yayınlanmış sürüm yoksa)
 * Kafa ünitesi arayüz paketini indirir, sha256 doğrular, sonra uygular.
 */
export interface WebUpdate { version: string; url: string; sha256: string; sizeBytes: number; publishedAt: string }

/** Hata gövdesi (4xx/5xx) */
export interface ApiError { error: string; message: string }
