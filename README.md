# KPSS Ataman

KPSS puanını yazınca başvurabileceğin güncel kamu ilanlarını gösteren sade, statik site.

- `public/` : site (HTML, CSS, JS). Vercel bu klasörü yayınlar.
- `public/data/ilanlar.json` : ilan listesi. Site bunu okur.
- `scripts/fetch-ilanlar.mjs` : kaynak sitelerden ilanları çekip listeyi günceller.
- `.github/workflows/ilanlar.yml` : çekiciyi günde 3 kez çalıştırır ve değişikliği repoya yazar. Vercel her commit'te siteyi yeniden yayınlar.
- `data/manuel.json` : elle ilan eklemek için. Her ilan: `baslik, kurum, il, kadro, ogrenim (lisans|onlisans|orta), puanTuru, tabanPuan, sonBasvuru (YYYY-MM-DD), url`.

## Vercel'e bağlama

1. vercel.com'da GitHub ile giriş yap, **Add New > Project** de, bu repoyu seç.
2. Ayarlara dokunma (`vercel.json` hazır), **Deploy**'a bas.
3. Proje adını `kpssataman` yaparsan adres `kpssataman.vercel.app` olur (Settings > General > Project Name).

## İlan çekici

İlk kurulumdan sonra GitHub'da **Actions > İlanları güncelle > Run workflow** ile elle çalıştır.
Çalışma bitince **debug** çıktısındaki ham sayfalar, her kaynağın gerçek yapısını gösterir. Kaynak sitelerin yapısı değişirse `extract` fonksiyonu buna göre ayarlanır.

Çekici, ilan metnindeki puan türü, taban puan ve son başvuru tarihini tahmin eder. Bulamadığını boş bırakır; site bu ilanlarda "Taban puan ilan metninde" yazar.
