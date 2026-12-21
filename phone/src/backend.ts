/**
 * Ekranların veri aldığı tek arayüz. Gerçek sunucu (`ApiBackend`) ve `?demo`
 * için örnek veri (`DemoBackend`) aynı sözleşmeyi uygular.
 */
import type {
  AssistantRequest, AssistantResponse, DeviceInfo, MaintenanceState, ParkLocation, RelayAccepted, RelayRequest,
  RelayStatus, TripListResponse, VehicleSnapshot,
} from '../../src/shared/api';
import type { TripRecord } from '../../src/core/trip/TripComputer';
import type { DataOrigin } from '../../src/core/types';
import { ApiClient, clearApiCache, type Fetched } from './api';
import type { StringStore } from './storage';

export interface Backend {
  readonly demo: boolean;
  me(): Promise<DeviceInfo>;
  snapshot(origin: DataOrigin): Promise<Fetched<VehicleSnapshot | null>>;
  trips(origin: DataOrigin, limit: number): Promise<Fetched<TripRecord[]>>;
  maintenance(origin: DataOrigin): Promise<Fetched<MaintenanceState | null>>;
  park(): Promise<Fetched<ParkLocation | null>>;
  parkHistory(limit: number): Promise<Fetched<ParkLocation[]>>;
  postPark(p: ParkLocation): Promise<void>;
  /** Asistana soru (sunucu araç bağlamını ve sohbet belleğini ekler) */
  ask(req: AssistantRequest): Promise<AssistantResponse>;
  /** Yanıtı kafa ünitesinde seslendirme kuyruğuna koy */
  relay(req: RelayRequest): Promise<RelayAccepted>;
  relayStatus(id: number): Promise<RelayStatus>;
}

const CACHE_KEYS = [
  'snapshot.real', 'snapshot.sim', 'trips.real', 'trips.sim',
  'maintenance.real', 'maintenance.sim', 'park', 'park.history',
] as const;

export class ApiBackend implements Backend {
  readonly demo = false;
  constructor(private readonly client: ApiClient) {}

  async me(): Promise<DeviceInfo> {
    const r = await this.client.get<DeviceInfo>('/v1/me');
    if (!r.data) throw new Error('Cihaz bilgisi boş geldi');
    return r.data;
  }

  snapshot(origin: DataOrigin): Promise<Fetched<VehicleSnapshot | null>> {
    return this.client.get<VehicleSnapshot>(`/v1/snapshot?origin=${origin}`, { cacheKey: `snapshot.${origin}`, allow404: true });
  }

  async trips(origin: DataOrigin, limit: number): Promise<Fetched<TripRecord[]>> {
    const r = await this.client.get<TripListResponse>(`/v1/trips?origin=${origin}&limit=${limit}`, { cacheKey: `trips.${origin}` });
    return { ...r, data: r.data?.trips ?? [] };
  }

  maintenance(origin: DataOrigin): Promise<Fetched<MaintenanceState | null>> {
    return this.client.get<MaintenanceState>(`/v1/maintenance?origin=${origin}`, { cacheKey: `maintenance.${origin}`, allow404: true });
  }

  park(): Promise<Fetched<ParkLocation | null>> {
    return this.client.get<ParkLocation>('/v1/park', { cacheKey: 'park', allow404: true });
  }

  async parkHistory(limit: number): Promise<Fetched<ParkLocation[]>> {
    const r = await this.client.get<{ items: ParkLocation[] }>(`/v1/park/history?limit=${limit}`, { cacheKey: 'park.history' });
    return { ...r, data: r.data?.items ?? [] };
  }

  postPark(p: ParkLocation): Promise<void> {
    return this.client.post('/v1/park', p);
  }

  ask(req: AssistantRequest): Promise<AssistantResponse> {
    return this.client.postJson<AssistantResponse>('/v1/assistant', req);
  }

  relay(req: RelayRequest): Promise<RelayAccepted> {
    return this.client.postJson<RelayAccepted>('/v1/assistant/relay', req);
  }

  relayStatus(id: number): Promise<RelayStatus> {
    return this.client.getJson<RelayStatus>(`/v1/assistant/relay/${id}`);
  }
}

export function clearBackendCache(store: StringStore): void {
  clearApiCache(store, CACHE_KEYS);
}
