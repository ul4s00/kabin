/**
 * Arıza kodu açıklamaları (genel SAE tanımları, Türkçe).
 * Üreticiye özel kodlar (P1xxx, P3xxx, U3xxx…) için yalnızca kategori verilir;
 * kesin anlamı Renault/Nissan servis belgesinden doğrulanmalıdır.
 */
export type DtcSeverity = 'info' | 'warn' | 'critical';

export interface DtcInfo {
  code: string;
  title: string;
  system: string;
  severity: DtcSeverity;
  /** Bilinen bir tanım mı, yoksa yalnızca kategoriden mi çıkarıldı */
  known: boolean;
  advice: string;
}

type Entry = [title: string, severity: DtcSeverity];

const DB: Readonly<Record<string, Entry>> = {
  P0016: ['Krank ve eksantrik mili konumları uyumsuz', 'warn'],
  P0087: ['Yakıt rayı basıncı çok düşük', 'critical'],
  P0088: ['Yakıt rayı basıncı çok yüksek', 'critical'],
  P0089: ['Yakıt basınç regülatörü performans sorunu', 'warn'],
  P0093: ['Yakıt sisteminde büyük kaçak algılandı', 'critical'],
  P0100: ['Hava akış (MAF) sensörü devre arızası', 'warn'],
  P0101: ['Hava akış (MAF) sensörü değer aralığı dışında', 'warn'],
  P0105: ['Manifold basınç (MAP) sensörü devre arızası', 'warn'],
  P0110: ['Emme havası sıcaklık sensörü devre arızası', 'info'],
  P0115: ['Motor soğutma suyu sıcaklık sensörü devre arızası', 'warn'],
  P0117: ['Soğutma suyu sıcaklık sensörü sinyali düşük', 'warn'],
  P0118: ['Soğutma suyu sıcaklık sensörü sinyali yüksek', 'warn'],
  P0190: ['Yakıt rayı basınç sensörü devre arızası', 'critical'],
  P0201: ['1. silindir enjektör devresi arızası', 'critical'],
  P0202: ['2. silindir enjektör devresi arızası', 'critical'],
  P0203: ['3. silindir enjektör devresi arızası', 'critical'],
  P0204: ['4. silindir enjektör devresi arızası', 'critical'],
  P0217: ['Motor aşırı ısınma durumu', 'critical'],
  P0234: ['Turbo aşırı basınç', 'critical'],
  P0299: ['Turbo basıncı düşük', 'warn'],
  P0335: ['Krank mili konum sensörü devre arızası', 'critical'],
  P0340: ['Eksantrik mili konum sensörü devre arızası', 'warn'],
  P0380: ['Kızdırma bujisi devresi arızası', 'warn'],
  P0400: ['EGR akışı arızası', 'warn'],
  P0401: ['EGR akışı yetersiz', 'warn'],
  P0403: ['EGR kontrol devresi arızası', 'warn'],
  P0470: ['Egzoz basınç sensörü arızası', 'warn'],
  P0500: ['Araç hız sensörü arızası', 'warn'],
  P0560: ['Sistem voltajı arızası', 'warn'],
  P0562: ['Sistem voltajı düşük', 'warn'],
  P0563: ['Sistem voltajı yüksek', 'warn'],
  P0670: ['Kızdırma bujisi kontrol modülü devresi', 'warn'],
  P2002: ['Partikül filtresi (DPF) verimi düşük', 'warn'],
  P2263: ['Turbo destek sistemi performans sorunu', 'warn'],
  P242F: ['Partikül filtresinde (DPF) kül birikimi', 'warn'],
  P2452: ['DPF basınç sensörü devre arızası', 'warn'],
  P2463: ['Partikül filtresinde (DPF) kurum birikimi', 'warn'],
  U0100: ['Motor kontrol ünitesiyle iletişim kayboldu', 'critical'],
  U0121: ['ABS ünitesiyle iletişim kayboldu', 'warn'],
  U0155: ['Gösterge paneliyle iletişim kayboldu', 'info'],
};

const SYSTEMS: Readonly<Record<string, string>> = {
  P: 'Motor ve aktarma organları',
  C: 'Şasi (fren, direksiyon, süspansiyon)',
  B: 'Gövde (klima, hava yastığı, konfor)',
  U: 'Araç içi ağ (CAN haberleşmesi)',
};

const P0_GROUPS: Readonly<Record<string, string>> = {
  '0': 'Yakıt, hava ve emisyon kontrolü',
  '1': 'Yakıt ve hava ölçümü',
  '2': 'Yakıt ve hava ölçümü (enjektör)',
  '3': 'Ateşleme sistemi veya tekleme',
  '4': 'Yardımcı emisyon kontrolü (EGR, DPF)',
  '5': 'Hız, rölanti ve yardımcı girişler',
  '6': 'Kontrol ünitesi ve çıkış devreleri',
  '7': 'Şanzıman',
  '8': 'Şanzıman',
  '9': 'Şanzıman',
};

const ADVICE: Readonly<Record<DtcSeverity, string>> = {
  info: 'Acil değil. Bir sonraki serviste kontrol ettir.',
  warn: 'Yakında bir servise göster. Gösterge panelinde ikaz varsa sürüşü kısalt.',
  critical: 'Ciddi olabilir. Güvenli bir yerde dur, gerekirse aracı servise çektir.',
};

export function describeDtc(rawCode: string): DtcInfo {
  const code = rawCode.trim().toUpperCase();
  const letter = code[0] ?? 'P';
  const system = SYSTEMS[letter] ?? 'Bilinmeyen sistem';
  const entry = DB[code];
  if (entry) {
    return { code, title: entry[0], system, severity: entry[1], known: true, advice: ADVICE[entry[1]] };
  }
  const generic = code[1] === '0' || (letter === 'P' && code[1] === '2');
  let title = generic ? 'Genel arıza kodu' : 'Üreticiye özel arıza kodu';
  if (letter === 'P' && code[1] === '0') title = `${P0_GROUPS[code[2]] ?? 'Motor'} arızası`;
  const severity: DtcSeverity = 'warn';
  return {
    code, title, system, severity, known: false,
    advice: `${ADVICE[severity]} Bu kodun kesin anlamı servis belgesinden doğrulanmalı.`,
  };
}

/** Simülasyonda rastgele arıza eklemek için bilinen kodlar. */
export const KNOWN_DTC_CODES: readonly string[] = Object.keys(DB);
