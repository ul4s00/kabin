/**
 * SALT-OKUNUR GÜVENCE.
 *
 * ELM327 adaptörüne gönderilecek her komut önce buradan geçer. Yalnızca
 * adaptör ayar komutlarına (AT…) ve veri OKUYAN OBD modlarına izin verilir.
 * ECU'ya yazan, arıza kodu silen, aktüatör süren veya güvenlik erişimi
 * isteyen her şey reddedilir. Android kabuğundaki Kotlin istemcisi de aynı
 * listeyi uygular (çift kilit).
 */

/** İzin verilen OBD-II modları (servisler). */
export const ALLOWED_OBD_MODES: Readonly<Record<string, string>> = {
  '01': 'Anlık veriler',
  '02': 'Donmuş kare (freeze frame)',
  '03': 'Kayıtlı arıza kodları',
  '06': 'Test sonuçları',
  '07': 'Bekleyen arıza kodları',
  '09': 'Araç bilgisi (VIN vb.)',
  '0A': 'Kalıcı arıza kodları',
};

/** Açıkça yasaklananlar — neden yasak olduklarıyla birlikte. */
export const FORBIDDEN_OBD_MODES: Readonly<Record<string, string>> = {
  '04': 'Arıza kodlarını ve emisyon hazır durumunu siler',
  '08': 'Araç bileşenlerini kontrol eder',
  '10': 'Teşhis oturumu değiştirir (UDS)',
  '11': 'ECU sıfırlar (UDS)',
  '14': 'Teşhis bilgisini siler (UDS)',
  '27': 'Güvenlik erişimi ister (UDS)',
  '28': 'İletişimi kontrol eder (UDS)',
  '2E': 'Veri yazar (UDS)',
  '2F': 'Giriş/çıkış kontrolü (UDS)',
  '31': 'Rutin çalıştırır (UDS)',
  '34': 'İndirme başlatır (yazılım yükleme)',
  '3B': 'Yerel veri yazar (KWP2000)',
  '3D': 'Belleğe yazar',
};

/** Adaptörün kendisini ayarlayan, araca hiçbir şey göndermeyen AT komutları. */
const ALLOWED_AT = new Set([
  'Z', 'WS', 'D', 'E0', 'E1', 'L0', 'L1', 'S0', 'S1', 'H0', 'H1',
  'SP0', 'SP6', 'TP0', 'DP', 'DPN', 'RV', 'I', 'AT0', 'AT1', 'AT2',
  'ST32', 'ST64', 'ST96', 'CAF1', 'M0', 'BD',
]);

export type GuardResult = { ok: true; normalized: string } | { ok: false; reason: string };

export function checkReadOnlyCommand(command: string): GuardResult {
  const cmd = command.replace(/\s+/g, '').toUpperCase();
  if (cmd.length === 0) return { ok: false, reason: 'Boş komut' };
  if (!/^[0-9A-Z]+$/.test(cmd)) return { ok: false, reason: 'Geçersiz karakter' };

  if (cmd.startsWith('AT')) {
    const at = cmd.slice(2);
    // ATSH (başlık ayarı) ve ATCRA gibi komutlar fiziksel adresleme açar; izin yok.
    return ALLOWED_AT.has(at)
      ? { ok: true, normalized: cmd }
      : { ok: false, reason: `İzin listesinde olmayan AT komutu: AT${at}` };
  }
  if (cmd.startsWith('ST')) return { ok: false, reason: 'STN özel komutlarına izin yok' };
  if (!/^[0-9A-F]+$/.test(cmd) || cmd.length % 2 !== 0) {
    return { ok: false, reason: 'OBD isteği çift sayıda onaltılık karakter olmalı' };
  }

  const mode = cmd.slice(0, 2);
  if (FORBIDDEN_OBD_MODES[mode]) return { ok: false, reason: `Mod ${mode} yasak: ${FORBIDDEN_OBD_MODES[mode]}` };
  if (!ALLOWED_OBD_MODES[mode]) return { ok: false, reason: `Bilinmeyen/izinsiz mod: ${mode}` };
  // Mod 01/02/09 tek PID (+ isteğe bağlı çerçeve) alır; uzun yükler yazma denemesi olabilir.
  if (cmd.length > 8) return { ok: false, reason: 'İstek çok uzun' };
  return { ok: true, normalized: cmd };
}

export class ReadOnlyViolation extends Error {}

export function assertReadOnly(command: string): string {
  const r = checkReadOnlyCommand(command);
  if (!r.ok) throw new ReadOnlyViolation(r.reason);
  return r.normalized;
}
