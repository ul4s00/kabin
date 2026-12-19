/**
 * Türkçe metin normalleştirme. Ses tanıma çıktısı "ı/i", "ş/s" karışık ya da
 * noktalama içerebilir; eşleştirme önce küçük harfe (tr-TR) sonra ASCII'ye indirir.
 */
const FOLD: Readonly<Record<string, string>> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

export function normalizeTr(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c] ?? c)
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bir hedefin sonundaki yönelme/bulunma eklerini kaba biçimde atar: "kadıköy'e" → "kadıköy" */
export function stripDestinationSuffix(raw: string): string {
  return raw
    .replace(/['’]\s*(ya|ye|a|e|na|ne)$/i, '')
    .replace(/\s+(adresine|adresime|tarafına)$/i, '')
    .trim();
}
