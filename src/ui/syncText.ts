import type { SyncState, SyncStatus } from '../sync/SyncService';
import { clock, dateShort } from './format';

const STATE_TEXT: Record<SyncState, string> = {
  off: 'Kapalı',
  idle: 'Eşitlendi',
  syncing: 'Eşitleniyor…',
  offline: 'Çevrimdışı',
  error: 'Hata',
  unauthorized: 'Jeton geçersiz',
};

/** Durum çubuğundaki bulut göstergesi için kısa durum adı. */
export function syncStateText(s: SyncStatus): string {
  if (s.state === 'idle' && s.pending > 0) return `${s.pending} bekliyor`;
  return STATE_TEXT[s.state];
}

/** "bugün 14:05" ya da "3 Ara 14:05" */
export function whenText(ms: number, now = Date.now()): string {
  const sameDay = new Date(ms).toDateString() === new Date(now).toDateString();
  return sameDay ? `bugün ${clock(new Date(ms))}` : dateShort(ms);
}

/** Ayarlardaki tek satırlık ayrıntılı durum. */
export function syncDetailText(s: SyncStatus): string {
  const parts = [STATE_TEXT[s.state]];
  parts.push(s.lastSyncAt ? `son eşitleme ${whenText(s.lastSyncAt)}` : 'henüz eşitlenmedi');
  parts.push(s.pending ? `kuyrukta ${s.pending} kayıt` : 'kuyruk boş');
  if (s.lastError) parts.push(`son hata: ${s.lastError}`);
  return parts.join(' · ');
}
