# CLAUDE.md — Kabin proje kuralları

Her göreve başlamadan önce `README.md` ve `docs/` içindeki belgeleri (özellikle `MIMARI.md`, `YOL_HARITASI.md`) oku.

## Proje
2014 Nissan Juke 1.5 dCi için akıllı multimedya. Arayüz: TypeScript (strict) + Vite, çerçevesiz DOM + Canvas 2D.
İleride Kotlin Android kabuğu (launcher, OBD, ses) ulas-server sunucusu `server/` klasöründe (Node 22, `node:http` + `node:sqlite`; kurulum `docs/SUNUCU.md`).

## Komutlar
- `npm run dev` — geliştirme sunucusu (port 5180)
- `npm run check` — tip kontrolü + birim testleri + derleme. **Her değişiklikten sonra çalıştır.**
- `npm run server:dev` — Kabin sunucusu (8787); `npm run server:token -- create --name "…" --kind headunit`
- `node scripts/ui-smoke.cjs http://localhost:5180` — Playwright arayüz akış testi (dev sunucusu açıkken)

## Kurallar
1. **Donanım uyumluluğunu varsayma.** Bilinmeyeni belgede "doğrulanacak" diye işaretle.
2. **Root / özel ROM gerektirmeyen** yöntemlere öncelik ver. Mevcut multimedya işlevlerini bozma.
3. **Salt-okunur:** araca yalnızca okuma komutu gider (`src/core/obd/readOnlyGuard.ts`). ECU'ya yazma, kod silme, aktüatör sürme eklenmez.
4. **Gerçek ve simülasyon verisi ayrı:** her örnekte `origin`, ayrı depolama alanı (`scoped(kv, origin)`), arayüzde görünür etiket.
5. **API anahtarı istemcide yok.** AI istekleri sunucudan geçer; istemci cihaz jetonu kullanır.
6. **Düşük donanım:** her karede yeni nesne/DOM oluşturma; canvas'lar yalnızca değişince ve görünürken çizer.
7. **Sürüşte dikkat:** sürüş kilidinde klavye, uzun listeler ve düzenleme kapalı; dokunma alanları büyük.
8. `src/core` DOM'a ve Android'e bağlı olmaz. Ayarlanabilir sayılar `src/core/config.ts` veya `src/ui/settings.ts`'te.
9. Arayüz metinleri Türkçe, kod İngilizce. Başka markaların arayüzleri birebir kopyalanmaz.
10. Yeni npm paketi eklemeden önce sor. Emin olmadığın tasarım kararında sor.
