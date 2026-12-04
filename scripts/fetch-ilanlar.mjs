// İlan çekici: kaynakları okur, doğrular, birleştirir ve public/data/ altına yazar.
// Çalıştırma: node scripts/fetch-ilanlar.mjs [--sadece=kamuilan,osym]   (Node 20+)
//
// Kurallar:
//  - Uydurma veri yok. Bulunamayan alan null kalır, doğrulanamayan kayıt yayına girmez.
//  - Kaynak okunamazsa o kaynağın eski kayıtları korunur ve hata sitede görünür.
//  - Canlı okuma başarısızsa yerel/<kaynak>.html dosyası varsa o sayfadan okunur ve bu durum açıkça belirtilir.
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { normalizeIlan, gecersizNeden } from './lib/common.mjs';
import { birlestir } from './lib/store.mjs';
import { KAYNAKLAR, KaynakHatasi } from './lib/sources.mjs';

const OUT = 'public/data/ilanlar.json';
const ARSIV = 'public/data/arsiv.json';
const MANUEL = 'data/manuel.json';
const OSYM_PENCERE_GUN = 90;

const arg = process.argv.find((a) => a.startsWith('--sadece='));
const sadece = arg ? new Set(arg.slice(9).split(',')) : null;

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}
async function varMi(path) { try { await stat(path); return true; } catch { return false; } }

function dosyaTarihi(path) {
  try {
    const t = execSync(`git log -1 --format=%cI -- "${path}"`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (t) return t;
  } catch {}
  return new Date().toISOString();
}

const gunOnce = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

async function main() {
  const simdi = new Date();
  const iso = simdi.toISOString();
  await mkdir('debug', { recursive: true });

  const eski = await readJson(OUT, { ilanlar: [], kaynaklar: [] });
  const eskiArsiv = await readJson(ARSIV, { arsiv: [] });
  const eskiDurum = new Map((eski.kaynaklar || []).map((k) => [k.id, k]));

  const yeni = [];
  const basarili = new Set();
  const durumlar = [];
  const rapor = [];
  const reddedilen = {};

  for (const src of KAYNAKLAR) {
    const onceki = eskiDurum.get(src.id) || {};
    if (sadece && !sadece.has(src.id)) {
      durumlar.push({ ...onceki, id: src.id, ad: src.ad, url: src.url });
      continue;
    }
    const r = { kaynak: src.id };
    rapor.push(r);
    const tampon = [];
    const ctx = { rapor: r, debug: async (ad, metin) => { tampon.push([ad, String(metin).slice(0, 120000)]); } };
    let ham = null, tur = 'canli', hata = null, kayitTarihi = null;

    try {
      ham = await src.canli(ctx);
    } catch (e) {
      hata = e instanceof KaynakHatasi ? e.message : 'Beklenmeyen hata: ' + e.message;
      r.hata = hata; r.hataTuru = e.tur || 'bilinmiyor';
    }

    // Canlı okuma olmadıysa, kullanıcının kaydettiği sayfa varsa ondan oku.
    const yerel = `yerel/${src.id}.html`;
    if (ham === null && await varMi(yerel)) {
      try {
        ham = src.kayitli(await readFile(yerel, 'utf8'));
        tur = 'kayitli-sayfa';
        kayitTarihi = dosyaTarihi(yerel);
        r.kayitliSayfa = { dosya: yerel, kayitTarihi, bulunan: ham.length };
      } catch (e) {
        r.kayitliSayfaHata = e.message;
      }
    }

    const okundu = ham !== null;
    let ilanlar = ham || [];
    // Ham sayfayı yalnızca ilan okunamadıysa sakla: ayarlama gereken yer burasıdır, depo şişmez.
    if (!ilanlar.length) for (const [ad, metin] of tampon) await writeFile('debug/' + ad, metin);
    if (src.id === 'osym') ilanlar = ilanlar.filter((i) => i.yayinTarihi && i.yayinTarihi >= gunOnce(OSYM_PENCERE_GUN));
    r.okunan = ilanlar.length;

    const eskiSayi = (eski.ilanlar || []).filter((i) => i.kaynak === src.id).length;
    const sifirKabul = src.id === 'osym' || eskiSayi === 0;
    const guvenilir = okundu && (ilanlar.length > 0 || sifirKabul);

    let gecerli = 0;
    for (const h of ilanlar) {
      const n = normalizeIlan(h, src.id);
      if (src.id === 'osym') n.kategori = 'merkezi';
      const neden = gecersizNeden(n);
      if (neden) { reddedilen[neden] = (reddedilen[neden] || 0) + 1; continue; }
      if (yeni.some((x) => x.id === n.id)) continue;
      yeni.push(n); gecerli++;
    }
    if (guvenilir) basarili.add(src.id);

    let durum, mesaj;
    if (!okundu) { durum = 'error'; mesaj = hata || 'Kaynak okunamadı.'; }
    else if (!guvenilir) { durum = 'warn'; mesaj = 'Sayfaya erişildi ancak ilan listesi okunamadı. Önceki kayıtlar korunuyor.'; }
    else if (src.id === 'osym') { durum = 'ok'; mesaj = gecerli ? `Son ${OSYM_PENCERE_GUN} günde ${gecerli} KPSS yerleştirme duyurusu bulundu.` : `Arşiv tarandı. Son ${OSYM_PENCERE_GUN} günde yeni KPSS yerleştirme duyurusu yok.`; }
    else { durum = gecerli ? 'ok' : 'warn'; mesaj = gecerli ? `${gecerli} ilan okundu.` : 'Sayfa okundu, listelenecek ilan bulunamadı.'; }
    if (tur === 'kayitli-sayfa' && okundu) mesaj += ` Canlı erişim yok, ${kayitTarihi.slice(0, 10)} tarihinde kaydedilen sayfadan okundu.`;

    durumlar.push({
      id: src.id, ad: src.ad, url: src.url, durum, mesaj, tur,
      sonDeneme: iso,
      sonBasarili: guvenilir ? (kayitTarihi || iso) : (onceki.sonBasarili || null),
      ilanSayisi: gecerli,
      ...(hata ? { hataTuru: r.hataTuru } : {}),
    });
    console.log(`${src.id}: ${durum} | ${mesaj}`);
  }

  // Elle eklenen ilanlar: aynı doğrulamadan geçer, kaynağı 'manuel' olarak görünür.
  const manuelHam = await readJson(MANUEL, []);
  const manuelIdler = new Set();
  for (const h of manuelHam) {
    const n = normalizeIlan(h, 'manuel');
    const neden = gecersizNeden(n);
    if (neden) { reddedilen['manuel: ' + neden] = (reddedilen['manuel: ' + neden] || 0) + 1; continue; }
    manuelIdler.add(n.id); yeni.push(n);
  }
  const eskiIlanlar = (eski.ilanlar || []).filter((i) => i.kaynak !== 'manuel' || manuelIdler.has(i.id));

  const sonuc = birlestir({ eski: { ilanlar: eskiIlanlar, arsiv: eskiArsiv.arsiv || [] }, yeni, basarili, simdi });
  const herhangiBasarili = [...basarili].length > 0;
  const sonBasarili = herhangiBasarili ? iso : (eski.sonBasarili || null);

  await mkdir('public/data', { recursive: true });
  await writeFile(OUT, JSON.stringify({
    guncelleme: iso,
    sonBasarili,
    kaynaklar: durumlar,
    istatistik: { ...sonuc.istatistik, reddedilen },
    ilanlar: sonuc.ilanlar,
  }, null, 2) + '\n');
  await writeFile(ARSIV, JSON.stringify({ guncelleme: iso, arsiv: sonuc.arsiv }, null, 2) + '\n');
  await writeFile('debug/rapor.json', JSON.stringify(rapor, null, 2));
  console.log(`Aktif ${sonuc.istatistik.aktif}, yeni ${sonuc.istatistik.yeni}, mükerrer ${sonuc.istatistik.mukerrer}, arşiv ${sonuc.istatistik.arsiv}, reddedilen ${JSON.stringify(reddedilen)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
