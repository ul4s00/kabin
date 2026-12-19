import { responseBytes } from '../obd/pids';

const LETTERS = ['P', 'C', 'B', 'U'] as const;

/** İki bayttan arıza kodu: 0x01 0x33 → "P0133". 0x0000 → null (boş yuva). */
export function decodeDtc(a: number, b: number): string | null {
  if (a === 0 && b === 0) return null;
  const letter = LETTERS[(a >> 6) & 0x03];
  const d1 = (a >> 4) & 0x03;
  const d2 = a & 0x0f;
  return `${letter}${d1}${d2.toString(16)}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * Mod 03/07/0A yanıtını çözer. CAN araçlarda (Juke 2014: ISO 15765-4)
 * yanıt "43 <adet> <A B>…" şeklindedir; eski protokollerde adet baytı yoktur.
 * Çok satırlı yanıtlarda her satır ayrı ECU'dur.
 */
export function parseDtcResponse(raw: string, mode: '03' | '07' | '0A' = '03', can = true): string[] {
  const header = parseInt(mode, 16) + 0x40;
  const codes = new Set<string>();
  for (const line of raw.split(/[\r\n]+/)) {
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
