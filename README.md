# KPSS Ataman

KPSS puanına göre aktif kamu personeli alım ilanlarını bulmaya yarayan statik site.

## Nasıl çalışır

- `public/`: site (HTML, CSS, JS). Vercel bu klasörü yayınlar. Eşleştirme `public/assets/match.js` içinde.
- `scripts/fetch-ilanlar.mjs`: kaynakları okur, doğrular, birleştirir. Çıktı: `public/data/ilanlar.json` (aktif) ve `public/data/arsiv.json` (arşiv).
- `scripts/lib/sources.mjs`: kaynak adaptörleri. `common.mjs` metinden alan çıkarır, `store.mjs` mükerrer ve arşiv mantığını yürütür.
- `.github/workflows/ilanlar.yml`: testleri çalıştırır, çekiciyi günde 3 kez (08.00, 14.00, 20.00 TSİ) çalıştırır ve değişikliği repoya yazar. Vercel her commit'te siteyi yeniler. Zamanlanmış görev olarak GitHub Actions kullanılır, çünkü Vercel Cron veriyi repoya yazamaz.
- `data/manuel.json`: elle ilan eklemek için. Her kayıt resmî bir `url` ve en az 8 karakterlik `baslik` içermelidir.
- `yerel/`: erişilemeyen kaynaklar için kaydedilmiş sayfalar (bkz. `yerel/README.md`).

## Veri kuralları

- Uydurma veri yok: ilandan okunamayan alan boş kalır ve sitede "okunamadı" olarak görünür.
- Resmî bağlantısı olmayan, dosya bağlantısı olan veya başlığı eksik kayıtlar yayına girmez.
- Son başvuru tarihi okunamayan kayıtlar aktif listeye alınmaz.
- Süresi dolan veya kaynağından kalkan ilanlar arşive taşınır. Aynı ilan birden çok kaynakta çıkarsa tek kayıtta birleşir.
- Bir kaynak okunamazsa eski kayıtları korunur, hata sitede ve `kaynaklar` alanında görünür.

## Bilinen kısıtlar

Bazı kaynaklar yurt dışı IP'lerinden erişime kapalıdır. GitHub Actions yurt dışında çalıştığı için bu kaynaklar canlı okunamayabilir. Durumları sitede "Resmî kaynaklar" bölümünde görünür. Bu kısıt aşılmaya çalışılmaz; bunun yerine `yerel/` klasörüne kaydedilen sayfa okunur.

## Geliştirme

```
npm test        # testler
npm run cek     # ilanları çek (Node 20+)
```
