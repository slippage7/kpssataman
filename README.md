# KPSS Ataman

KPSS puanına göre aktif kamu personeli alım ilanlarını bulmaya yarayan statik site.

## Nasıl çalışır

- `public/`: site (HTML, CSS, JS). Vercel bu klasörü yayınlar. Eşleştirme `public/assets/match.js` içinde.
- `scripts/fetch-ilanlar.mjs`: kaynakları okur, doğrular, birleştirir. Çıktı: `public/data/ilanlar.json` (aktif) ve `public/data/arsiv.json` (arşiv).
- `scripts/lib/sources.mjs`: kaynak adaptörleri. `common.mjs` metinden alan çıkarır, `store.mjs` mükerrer ve arşiv mantığını yürütür.
- `.github/workflows/ilanlar.yml`: testleri çalıştırır, çekiciyi günde 3 kez (08.00, 14.00, 20.00 TSİ) çalıştırır ve değişikliği repoya yazar. Vercel her commit'te siteyi yeniler. Zamanlanmış görev olarak GitHub Actions kullanılır, çünkü Vercel Cron veriyi repoya yazamaz.
- `data/manuel.json`: elle ilan eklemek için. Her kayıt resmi bir `url` ve en az 8 karakterlik `baslik` içermelidir.
- `yerel/`: erişilemeyen kaynaklar için kaydedilmiş sayfalar (bkz. `yerel/README.md`).

## Veri kuralları

- Uydurma veri yok: ilandan okunamayan alan boş kalır ve sitede "okunamadı" olarak görünür.
- Resmi bağlantısı olmayan, dosya bağlantısı olan veya başlığı eksik kayıtlar yayına girmez.
- Son başvuru tarihi okunamayan kayıtlar aktif listeye alınmaz.
- Süresi dolan veya kaynağından kalkan ilanlar arşive taşınır. Aynı ilan birden çok kaynakta çıkarsa tek kayıtta birleşir.
- Bir kaynak okunamazsa eski kayıtları korunur, hata sitede ve `kaynaklar` alanında görünür.

## Bilinen kısıtlar

Bazı kaynaklar yurt dışı IP'lerinden erişime kapalıdır. GitHub Actions yurt dışında çalıştığı için bu kaynaklar canlı okunamayabilir. Durumları sitede "Resmi kaynaklar" bölümünde görünür. Bu kısıt aşılmaya çalışılmaz; bunun yerine `yerel/` klasörüne kaydedilen sayfa okunur.

## Geliştirme

```
npm test        # testler
npm run cek     # ilanları çek (Node 20+)
```

## Canlı okuma (Vercel)

`api/ilanlar.mjs`, kaynakları Avrupa'daki (fra1) Vercel sunucusundan okur ve sonucu CDN'de 30 dakika önbellekte tutar. Site önce bu servisi, olmazsa GitHub'daki `public/data/ilanlar.json` dosyasını kullanır.

- Kariyer Kapısı resmi RSS yayını (`/RSS`) okunur. Yayında son başvuru tarihi yoktur, bu yüzden kartlarda "Resmi ilandan doğrulayın" yazar.
- İŞKUR kamu işyeri ilanları sayfalar gezilerek okunur.
- SBB Kamu İlanları bölge kısıtı nedeniyle okunamaz. Resmî Gazete ilanları serbest metin olduğu için otomatik okunmaz.

## SBB ilanlarını günlük yükleme (Tampermonkey)

SBB Kamu İlanları yurt dışından açılmadığı için sayfa Türkiye'deki tarayıcıdan yüklenir.
`araclar/kamuilan-yukle.user.js` betiği, SBB sayfasını açtığınızda günde bir kez sayfa kaynağını
`yerel/kamuilan.html` olarak depoya yükler. Yükleme çekiciyi hemen çalıştırır.
