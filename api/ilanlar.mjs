// Canlı ilan servisi: kaynakları Avrupa'daki Vercel sunucusundan okur. Sonuç CDN'de önbelleğe alınır.
// Kaynak okunamazsa hata nedeni yanıtta açıkça yer alır. Uydurma veri üretilmez.
import { normalizeIlan, gecersizNeden } from '../scripts/lib/common.mjs';
import { birlestir } from '../scripts/lib/store.mjs';
import { KAYNAKLAR, KaynakHatasi } from '../scripts/lib/sources.mjs';

const OSYM_PENCERE_GUN = 90;
const gunOnce = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

async function oku(src) {
  const ctx = { rapor: {}, debug: async () => {} };
  try {
    const ham = await src.canli(ctx);
    return { src, ham };
  } catch (e) {
    return { src, hata: e instanceof KaynakHatasi ? e.message : 'Beklenmeyen hata: ' + e.message, hataTuru: e.tur || 'bilinmiyor' };
  }
}

export default async function handler(req, res) {
  const simdi = new Date(), iso = simdi.toISOString();
  const sonuclar = await Promise.all(KAYNAKLAR.map(oku));
  const yeni = [], basarili = new Set(), kaynaklar = [], reddedilen = {};

  for (const { src, ham, hata, hataTuru } of sonuclar) {
    if (!ham) { kaynaklar.push({ id: src.id, ad: src.ad, url: src.url, durum: 'error', mesaj: hata, tur: 'canli', sonDeneme: iso, sonBasarili: null, ilanSayisi: 0, hataTuru }); continue; }
    let liste = ham;
    if (src.id === 'osym') liste = liste.filter((i) => i.yayinTarihi && i.yayinTarihi >= gunOnce(OSYM_PENCERE_GUN));
    let gecerli = 0;
    for (const h of liste) {
      const n = normalizeIlan(h, src.id);
      if (src.id === 'osym') n.kategori = 'merkezi';
      const neden = gecersizNeden(n);
      if (neden) { reddedilen[neden] = (reddedilen[neden] || 0) + 1; continue; }
      yeni.push(n); gecerli++;
    }
    const guvenilir = gecerli > 0 || src.id === 'osym';
    if (guvenilir) basarili.add(src.id);
    const mesaj = src.id === 'osym'
      ? (gecerli ? `Son ${OSYM_PENCERE_GUN} günde ${gecerli} KPSS yerleştirme duyurusu bulundu.` : `Arşiv tarandı. Son ${OSYM_PENCERE_GUN} günde yeni KPSS yerleştirme duyurusu yok.`)
      : gecerli ? `${gecerli} ilan okundu.` : 'Sayfa okundu, listelenecek ilan bulunamadı.';
    kaynaklar.push({ id: src.id, ad: src.ad, url: src.url, durum: gecerli || src.id === 'osym' ? 'ok' : 'warn', mesaj, tur: 'canli', sonDeneme: iso, sonBasarili: guvenilir ? iso : null, ilanSayisi: gecerli });
  }

  const sonuc = birlestir({ eski: { ilanlar: [], arsiv: [] }, yeni, basarili, simdi });
  // Canlı okumada ilk görülme tarihi bilinmez; yalnızca kaynağın verdiği yayım tarihi kullanılır.
  const ilanlar = sonuc.ilanlar.map((i) => ({ ...i, ilkGorulme: i.yayinTarihi ? i.yayinTarihi + 'T09:00:00+03:00' : null }));

  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'public, s-maxage=1800, stale-while-revalidate=43200');
  res.status(200).send(JSON.stringify({
    canli: true, guncelleme: iso, sonBasarili: basarili.size ? iso : null,
    kaynaklar, istatistik: { ...sonuc.istatistik, reddedilen }, ilanlar,
  }));
}
