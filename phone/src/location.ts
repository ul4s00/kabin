/** Telefon konumu (Geolocation API). İzin yoksa ya da zaman aşımında anlaşılır Türkçe hata. */
import type { PhonePos } from './context';

export const LOCATE_TIMEOUT_MS = 15_000;

export function locatePhone(): Promise<PhonePos> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('Bu tarayıcı konum vermiyor')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, accuracyM: Math.round(p.coords.accuracy), at: p.timestamp }),
      (err) => reject(new Error(
        err.code === err.PERMISSION_DENIED ? 'Konum izni verilmedi. Ayarlar › Safari › Konum (ya da uygulama) üzerinden izin ver.'
          : err.code === err.TIMEOUT ? 'Konum zamanında alınamadı, açık alanda tekrar dene'
            : 'Konum alınamadı')),
      { enableHighAccuracy: true, timeout: LOCATE_TIMEOUT_MS, maximumAge: 30_000 },
    );
  });
}

/** Daha önce izin verildiyse sessizce konum alınabilir mi? (Safari 16+; bilinmiyorsa false) */
export async function locationGranted(): Promise<boolean> {
  try {
    if (!navigator.permissions) return false;
    const st = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return st.state === 'granted';
  } catch {
    return false;
  }
}
