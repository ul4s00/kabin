import { responseBytes } from '../obd/pids';

const LETTERS = ['P', 'C', 'B', 'U'] as const;

/** ISO-TP ilk satırı: toplam bayt sayısı, 3 onaltılık hane (ör. "00A"). */
const ISO_TP_LENGTH = /^[0-9A-Fa-f]{3}$/;
/** ISO-TP çerçeve satırı: "0: 43 04 01 33 02 17" */
const ISO_TP_FRAME = /^([0-9A-Fa-f]):\s*(.*)$/;

/** İki bayttan arıza kodu: 0x01 0x33 → "P0133". 0x0000 → null (boş yuva). */
export function decodeDtc(a: number, b: number): string | null {
  if (a === 0 && b === 0) return null;
  const letter = LETTERS[(a >> 6) & 0x03];
  const d1 = (a >> 4) & 0x03;
  const d2 = a & 0x0f;
  return `${letter}${d1}${d2.toString(16)}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * ATCAF1 + ATH0 ile çok çerçeveli CAN (ISO-TP) yanıtını birleştirir:
 * ```
 * 00A
 * 0: 43 04 01 33 02 17
 * 1: 00 87 24 63 00 00
 * ```
 * Uzunluk satırıyla başlayan çerçeveler tek onaltılık satıra birleşir ve uzunluğa göre
 * kesilir (dolgu baytları atılır). Diğer satırlar (tek çerçeveli ECU'lar) aynen kalır;
 * böylece birden çok ECU'nun karışık yanıtı satır satır çözülür. Uzunluk satırı olmayan
 * çerçeve satırı ("0: …") birleştirilmez ve çözülemez (yok sayılır).
 * Kotlin karşılığı: `DtcParser.assembleIsoTp` (android/obd-core) — davranış birebir.
 */
export function assembleIsoTp(lines: readonly string[]): string[] {
  const out: string[] = [];
  let pending: string | null = null;
  let pendingLength = 0;
  const flush = (): void => {
    if (pending === null) return;
    out.push(pending.slice(0, pendingLength * 2));
    pending = null;
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const frame = ISO_TP_FRAME.exec(line);
    if (ISO_TP_LENGTH.test(line)) {
      flush();
      pending = '';
      pendingLength = parseInt(line, 16);
    } else if (frame && pending !== null) {
      pending += frame[2].replace(/\s+/g, '');
    } else {
      flush();
      out.push(rawLine);
    }
  }
  flush();
  return out;
}

/**
 * Mod 03/07/0A yanıtını çözer. CAN araçlarda (Juke 2014: ISO 15765-4)
 * yanıt "43 <adet> <A B>…" şeklindedir; eski protokollerde adet baytı yoktur.
 * Çok satırlı yanıtlarda her satır ayrı ECU'dur; 2'den fazla kodu olan ECU'nun
 * çok çerçeveli (ISO-TP) yanıtı önce {@link assembleIsoTp} ile birleştirilir.
 */
export function parseDtcResponse(raw: string, mode: '03' | '07' | '0A' = '03', can = true): string[] {
  const header = parseInt(mode, 16) + 0x40;
  const codes = new Set<string>();
  for (const line of assembleIsoTp(raw.split(/[\r\n]+/))) {
    const bytes = responseBytes(line);
    if (!bytes || bytes[0] !== header) continue;
    const payload = bytes.slice(can ? 2 : 1);
    for (let i = 0; i + 1 < payload.length; i += 2) {
      const code = decodeDtc(payload[i], payload[i + 1]);
      if (code) codes.add(code);
    }
  }
  return Array.from(codes);
}
