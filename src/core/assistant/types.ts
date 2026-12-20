import type { DueInfo } from '../maintenance/maintenance';
import type { TripRecord, TripStats } from '../trip/TripComputer';
import type { DataOrigin, TelemetrySample } from '../types';

export type MediaCommand = 'play' | 'pause' | 'next' | 'previous';

/** Asistanın arayüzden istediği eylemler. Eylemi platform köprüsü uygular. */
export type AssistantAction =
  | { type: 'navigate'; destination: string }
  | { type: 'media'; command: MediaCommand }
  | { type: 'theme'; mode: 'day' | 'night' | 'auto' }
  | { type: 'open'; screen: 'vehicle' | 'trips' | 'diagnostics' | 'maintenance' | 'apps' };

export interface AssistantReply {
  text: string;
  actions: AssistantAction[];
  /** Yanıtı üreten sağlayıcı: 'offline' | 'server' … */
  provider: string;
  intent: string;
}

/** Kişisel hafıza. Hassas veriler yerelde kalır; sunucuya yalnızca gerekirse gider. */
export interface MemoryStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  all(): Record<string, string>;
  remove(key: string): void;
}

/** Son park konumu (sunucudan ya da ünitenin konumundan). Gerçek dünya bilgisi; origin taşımaz. */
export interface ParkInfo {
  lat: number;
  lon: number;
  at: number;
  accuracyM: number | null;
  note?: string;
}

/** Asistanın okuyabildiği araç bağlamı. Yalnızca okuma. */
export interface AssistantContext {
  origin: DataOrigin;
  latest(): TelemetrySample | null;
  trip(): TripStats | null;
  dtcs(): Promise<string[]>;
  maintenance(): DueInfo[];
  memory: MemoryStore;
  now(): Date;
  online(): boolean;
  driving(): boolean;
  /** Bu kaynağın (origin) bitmiş yolculukları, yeniden eskiye. Yoksa geçmiş soruları yanıtlanamaz. */
  trips?(): TripRecord[];
  /** Son park konumu; bilinmiyorsa null. */
  parking?(): Promise<ParkInfo | null>;
}

export interface AssistantProvider {
  readonly id: string;
  /** null dönerse sıradaki sağlayıcı denenir. */
  respond(utterance: string, ctx: AssistantContext): Promise<AssistantReply | null>;
}
