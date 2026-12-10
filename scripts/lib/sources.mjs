// Kaynak adaptörleri. Her adaptör ya ham ilan kayıtları döndürür ya da nedenini açıkça yazan bir hata fırlatır.
// Hiçbir adaptör eksik alanı tahmin etmez: bulunamayan alan null kalır.
import {
  stripTags, decodeHtml, trDate, extractLinks, levelsOf, pointTypeOf, cutoffOf, deadlineOf,
  kontenjanOf, kategoriOf, makeId,
} from './common.mjs';

export const UA = 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0; +https://kpssataman.vercel.app)';

export class KaynakHatasi extends Error {
  constructor(mesaj, tur = 'hata') { super(mesaj); this.tur = tur; }
}

const ILK_HARF = (x) => { const t = String(x || '').toLocaleLowerCase('tr'); return t.replace(/(^|[\s/(-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr')); };
const KISIT = /Geographic Restriction|Access Restricted|Access from your region|erişiminiz engellenmiştir/i;

export async function get(url, opts = {}) {
  let res;
  try {
    res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(opts.timeout || 15000),
      ...opts,
      headers: { 'user-agent': UA, 'accept-language': 'tr-TR,tr;q=0.9', ...(opts.headers || {}) },
    });
  } catch (e) {
    const kod = e.cause?.code || e.name;
    if (kod === 'UND_ERR_CONNECT_TIMEOUT' || kod === 'TimeoutError') throw new KaynakHatasi('Bağlantı zaman aşımına uğradı. Kaynak bu sunucudan erişime kapalı olabilir.', 'zaman-asimi');
    throw new KaynakHatasi('Bağlantı kurulamadı (' + (kod || e.message) + ').');
  }
  const text = await res.text();
  if (KISIT.test(text.slice(0, 6000))) throw new KaynakHatasi('Kaynak bu sunucunun bulunduğu bölgeden erişime izin vermiyor (bölge kısıtı).', 'kisit');
  if (res.status === 403) throw new KaynakHatasi('Kaynak erişimi reddetti (HTTP 403).', 'kisit');
  if (!res.ok) throw new KaynakHatasi('Kaynak HTTP ' + res.status + ' döndürdü.');
  return { status: res.status, text, url: res.url };
}

/* ---------- Kariyer Kapısı ---------- */

// Tarayıcıda açılmış ve kaydedilmiş sayfadaki ilan satırlarını okur (sitenin kendi şablonuna göre).
export function parseKariyerKapisiDom(html, base = 'https://kariyerkapisi.gov.tr/') {
  const out = [];
  for (const parca of String(html).split(/<hr[^>]*>/i)) {
    if (!/kurum_logolari_icin/.test(parca)) continue;
    const kurum = (parca.match(/<b>([\s\S]*?)<\/b>/i) || [])[1];
    const birim = (parca.match(/<\/b>\s*<br\s*\/?>\s*<span[^>]*>([\s\S]*?)<\/span>/i) || [])[1];
    const baslik = (parca.match(/font-weight:\s*600[^>]*>([\s\S]*?)<\/span>/i) || [])[1];
    const tarih = (parca.match(/<b>([^<]*)<\/b>\s*<br\s*\/?>\s*<b>/i) || [])[1];
    const href = (parca.match(/<a\s+href="([^"]+)"[^>]*class="btn/i) || [])[1];
    if (!baslik || !href) continue;
    let url;
    try { url = new URL(decodeHtml(href), base).toString(); } catch { continue; }
    const kb = decodeHtml(stripTags(baslik));
    const metin = [kb, kurum, birim].map((x) => decodeHtml(stripTags(x || ''))).join(' ');
    out.push({
      anahtar: url,
      url,
      baslik: kb,
      kurum: decodeHtml(stripTags(kurum || '')) || null,
      birim: decodeHtml(stripTags(birim || '')) || null,
      ogrenim: levelsOf(metin),
      puanTuru: pointTypeOf(metin),
      tabanPuan: cutoffOf(metin),
      kontenjan: kontenjanOf(metin),
      sonBasvuru: trDate(decodeHtml(stripTags(tarih || ''))),
      kategori: kategoriOf(metin, 'memur'),
    });
  }
  return out;
}

function kariyerKapisiApiKaydi(i) {
  const kk = 'https://kariyerkapisi.gov.tr';
  const url = i.ilanTipi === 1 ? `${kk}/IlanDetay?i=${i.guid}` : i.basvuruLinki;
  const metin = [i.ilanBaslik, i.kurumAdi, i.birimAdi].join(' ');
  return {
    anahtar: i.guid || url,
    url,
    baslik: decodeHtml(String(i.ilanBaslik || '').trim()),
    kurum: i.kurumAdi || null,
    birim: i.birimAdi || null,
    ogrenim: levelsOf(metin),
    puanTuru: pointTypeOf(metin),
    tabanPuan: cutoffOf(metin),
    kontenjan: kontenjanOf(metin),
    sonBasvuru: i.bitTarih ? String(i.bitTarih).slice(0, 10) : null,
    kategori: kategoriOf(metin, 'memur'),
  };
}

// Kariyer Kapısı'nın resmî RSS yayını. Yayında son başvuru tarihi yoktur; bulunmayan alan null kalır.
const KK_KATEGORI = [[/sözleşmeli/i, 'sozlesmeli'], [/işçi/i, 'isci'], [/memur|kadro/i, 'memur'], [/üniversite|akademik|öğretim/i, 'universite']];
export function parseKariyerKapisiRss(xml) {
  const out = [];
  const etiket = (blok, ad) => {
    const m = blok.match(new RegExp('<' + ad + '[^>]*>([\\s\\S]*?)</' + ad + '>', 'i'));
    return m ? decodeHtml(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim() : null;
  };
  for (const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const blok = m[1];
    const url = etiket(blok, 'link');
    const baslik = etiket(blok, 'title');
    if (!url || !baslik) continue;
    const tur = etiket(blok, 'category') || '';
    const pub = etiket(blok, 'pubDate');
    const t = pub ? new Date(pub) : null;
    const yayin = t && !isNaN(t) ? t.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }) : null;
    const ayrac = baslik.indexOf(' - ');
    const kurum = ayrac > 2 ? ILK_HARF(baslik.slice(0, ayrac)) : null;
    const metin = baslik + ' ' + tur;
    out.push({
      anahtar: url, url, baslik,
      kurum,
      birim: tur || null,
      ogrenim: levelsOf(metin), puanTuru: pointTypeOf(metin), tabanPuan: cutoffOf(metin), kontenjan: kontenjanOf(metin),
      yayinTarihi: yayin,
      kategori: (KK_KATEGORI.find(([r]) => r.test(metin)) || [0, kategoriOf(metin, 'memur')])[1],
    });
  }
  return out;
}

async function kariyerKapisiCanli(ctx) {
  const kk = 'https://kariyerkapisi.gov.tr';
  let rssHata = null;
  try {
    const r = await get(kk + '/RSS', { timeout: 12000 });
    await ctx.debug('kk-rss.xml', r.text);
    return parseKariyerKapisiRss(r.text);
  } catch (e) { rssHata = e; }
  // RSS açılmadıysa sitenin ilan servisi denenir.
  try {
    const res = await get('https://api.kariyerkapisi.gov.tr/api/ilan/SearchIlanPublic', {
      method: 'POST', timeout: 12000,
      headers: { 'content-type': 'application/json', accept: 'application/json', origin: kk, referer: kk + '/isealim' },
      body: JSON.stringify({ krM_ID: 0, searchText: '', il: '0', ilanTuru: '0' }),
    });
    await ctx.debug('kk-api.json', res.text);
    const liste = JSON.parse(res.text);
    if (!Array.isArray(liste)) throw new KaynakHatasi('Kariyer Kapısı ilan servisi liste döndürmedi.');
    ctx.rapor.alanlar = liste[0] ? Object.keys(liste[0]) : null;
    return liste.filter((i) => i && i.ilanBaslik).map(kariyerKapisiApiKaydi);
  } catch { throw rssHata; }
}

/* ---------- SBB Kamu İlanları (sayfa yapısı henüz doğrulanmadı) ---------- */

const NAV = /(giriş|kayıt ol|hakkında|iletişim|sıkça|gizlilik|çerez|kullanım|ana sayfa|ilan ver)/i;
const ILAN_ANAHTAR = /(alım|alınacak|personel|işçi|sözleşmeli|memur|kadro|pozisyon)/i;

export function parseGenelBaglantilar(html, base, varsayilanKategori = null) {
  return extractLinks(html, base, { anahtar: ILAN_ANAHTAR, enAz: 25 })
    .filter((l) => !NAV.test(l.metin))
    .map((l) => ({
      anahtar: l.url, url: l.url, baslik: l.metin,
      ogrenim: levelsOf(l.metin), puanTuru: pointTypeOf(l.metin), tabanPuan: cutoffOf(l.metin),
      kontenjan: kontenjanOf(l.metin), sonBasvuru: deadlineOf(l.metin),
      kategori: kategoriOf(l.metin, varsayilanKategori),
    }));
}

/* ---------- SBB Kamu İlanları (kamuilan.sbb.gov.tr) ---------- */

const AYLAR = { ocak: 1, şubat: 2, mart: 3, nisan: 4, mayıs: 5, haziran: 6, temmuz: 7, ağustos: 8, eylül: 9, ekim: 10, kasım: 11, aralık: 12 };
const ayNo = (ad) => AYLAR[String(ad || '').toLocaleLowerCase('tr').trim()] || null;
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const gunFarki = (a, b) => Math.abs(new Date(a + 'T00:00:00Z') - new Date(b + 'T00:00:00Z')) / 86400000;

// Sayfadaki tarihlerde yıl yazmaz. Yıl, sayfanın kendi görsel adreslerindeki sürüm tarihinden (#6.12.2026) çıkarılır.
export function parseKamuIlanSBB(html, base = 'https://kamuilan.sbb.gov.tr/') {
  const ref = html.match(/#(\d{1,2})\.(\d{1,2})\.(20\d{2})\b/);
  if (!ref) throw new KaynakHatasi('SBB sayfasında tarih bilgisi bulunamadı. Sayfa yapısı değişmiş olabilir.', 'yapi');
  const refIso = iso(+ref[3], +ref[2], +ref[1]);
  const liste = html.slice(Math.max(html.indexOf('id="nav2"'), 0));
  const gruplar = liste.split(/<li><time class=['"]cbp_tmtime['"]>/).slice(1);
  const out = [];
  const gorulen = new Set();
  for (const g of gruplar) {
    const gm = g.match(/^<h4>\s*(\d{1,2})\s*<\/h4>\s*<h3>\s*([^<\s]+)\s*<\/h3>/);
    if (!gm) continue;
    const gun = +gm[1], ay = ayNo(gm[2]); if (!ay) continue;
    let yil = +ref[3];
    if (iso(yil, ay, gun) > refIso) yil -= 1;
    const yayin = iso(yil, ay, gun);
    const re = /<a href=['"](ilanDetay\.aspx\?kod=[^'"]*)['"][^>]*>.*?<p class=['"]alt_p1['"]>(.*?)<\/p>\s*<p class=['"]alt_p2['"]>(.*?)<\/p>/gs;
    let m;
    while ((m = re.exec(g))) {
      const kurum = decodeHtml(stripTags(m[2])).trim();
      const alt = m[3];
      let detayUrl = base;
      try { detayUrl = new URL(decodeHtml(m[1]), base).toString(); } catch { /* ana sayfa */ }
      const tm = alt.match(/<em[^>]*>\s*\(\s*(\d{1,2})\s+([^\s\-–]+)\s*[-–]\s*(\d{1,2})\s+([^\s)]+)\s*\)\s*<\/em>/);
      const metinHam = decodeHtml(stripTags(alt.replace(/<em[\s\S]*?<\/em>/, ''))).replace(/\s+/g, ' ').trim();
      if (!kurum || !metinHam) continue;
      // Kaynakta büyük harfli metnin içinde küçük "ü" gibi harfler kalabiliyor (SüREKLİ): Türkçe kurallarla düzeltilir.
      const metin = /[A-ZÇĞİÖŞÜ]{3,}/.test(metinHam) ? metinHam.toLocaleUpperCase('tr') : metinHam;
      let bas = null, son = null;
      if (tm && ayNo(tm[2]) && ayNo(tm[4])) {
        // Başlangıç yılı: yayım tarihine en yakın olan. Bitiş: başlangıçtan sonraki ilk uygun tarih.
        const adaylar = [yil - 1, yil, yil + 1].map((y) => iso(y, ayNo(tm[2]), +tm[1]));
        bas = adaylar.sort((a, b) => gunFarki(a, yayin) - gunFarki(b, yayin))[0];
        const by = +bas.slice(0, 4);
        son = iso(by, ayNo(tm[4]), +tm[3]);
        if (son < bas) son = iso(by + 1, ayNo(tm[4]), +tm[3]);
      }
      const km = metin.match(/^(\d+)\s+(?:ADET\s+)?(.+?)\s+ALACAK$/i);
      const kadro = km ? km[2].trim() : null;
      const anahtar = [kurum, metinHam, bas || yayin].join('|'); // kimlik, harf düzeltmesinden etkilenmez
      if (gorulen.has(anahtar)) continue;
      gorulen.add(anahtar);
      out.push({
        anahtar, url: base, baslik: `${kurum} – ${metin}`, kurum, kadro,
        kontenjan: km ? Number(km[1]) : null,
        yayinTarihi: yayin, baslangicTarihi: bas, sonBasvuru: son,
        kategori: kategoriOf(metin, 'memur'),
      });
    }
  }
  if (!out.length) throw new KaynakHatasi('SBB sayfasından ilan okunamadı. Sayfa yapısı değişmiş olabilir.', 'yapi');
  return out;
}

async function kamuIlanCanli(ctx) {
  const r = await get('https://kamuilan.sbb.gov.tr/');
  await ctx.debug('kamuilan.html', r.text);
  return /cbp_tmtimeline/.test(r.text) ? parseKamuIlanSBB(r.text, r.url) : parseGenelBaglantilar(r.text, r.url, 'memur');
}

/* ---------- ÖSYM ---------- */

export function parseOsym(html, base = 'https://www.osym.gov.tr/') {
  const desen = /kpss.*(tercih|yerleştirme|kadro|pozisyon)|((tercih|yerleştirme).*)kpss/i;
  const out = [];
  for (const l of extractLinks(html, base, { anahtar: desen, enAz: 12 })) {
    const baslik = decodeHtml(l.metin);
    out.push({
      anahtar: l.url, url: l.url, baslik,
      yayinTarihi: trDate(baslik), kategori: 'merkezi',
    });
  }
  return out;
}

async function osymCanli(ctx) {
  const r = await get('https://www.osym.gov.tr/SinavGrubu/Menu/338');
  await ctx.debug('osym.html', r.text);
  return parseOsym(r.text, r.url);
}

/* ---------- Resmî Gazete ---------- */

export function parseResmiGazete(html, base = 'https://www.resmigazete.gov.tr/') {
  const desen = /(personel|memur|işçi|sözleşmeli|kamu görevlisi|kadro|alım|istihdam)/i;
  return extractLinks(html, base, { anahtar: desen, enAz: 20 }).map((l) => ({
    anahtar: l.url, url: l.url, baslik: decodeHtml(l.metin),
    ogrenim: levelsOf(l.metin), puanTuru: pointTypeOf(l.metin), tabanPuan: cutoffOf(l.metin),
    kontenjan: kontenjanOf(l.metin), sonBasvuru: deadlineOf(l.metin), kategori: kategoriOf(l.metin),
  }));
}

async function resmiGazeteCanli() {
  // Resmî Gazete ilanları kurumların serbest metinleridir; güvenilir biçimde ayrıştırılamadığı için ilan çıkarılmaz.
  throw new KaynakHatasi('Resmî Gazete ilanları serbest metindir ve otomatik okunmaz. Kaynağı doğrudan inceleyin.', 'desteklenmiyor');
}

/* ---------- İŞKUR (kamu işyerleri filtresi) ---------- */

// ASP.NET formunun tarayıcının göndereceği tüm alanlarını (gizli alanlar, varsayılan seçimler) toplar.
export function aspnetAlanlari(html) {
  const f = {};
  const nitelik = (etiket, ad) => { const m = etiket.match(new RegExp('\\s' + ad + '="([^"]*)"', 'i')); return m ? decodeHtml(m[1]) : null; };
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    const ad = nitelik(m[0], 'name'); if (!ad) continue;
    const tur = (nitelik(m[0], 'type') || 'text').toLowerCase();
    if (['submit', 'button', 'image', 'reset', 'file'].includes(tur)) continue;
    if ((tur === 'radio' || tur === 'checkbox') && !/\schecked\b/i.test(m[0])) continue;
    f[ad] = nitelik(m[0], 'value') ?? (tur === 'checkbox' ? 'on' : '');
  }
  for (const m of html.matchAll(/<select\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)) {
    const secenekler = [...m[2].matchAll(/<option\b([^>]*)>/gi)];
    if (!secenekler.length) continue;
    const secili = secenekler.find((o) => /\sselected\b/i.test(o[1])) || secenekler[0];
    f[decodeHtml(m[1])] = nitelik(secili[1], 'value') ?? '';
  }
  return f;
}

const IS_ADRES = 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx';

// İŞKUR sonuç tablosundaki her satırı okur. Tabloda olmayan alan (öğrenim, KPSS şartı) null kalır.
export function parseIskur(html) {
  const out = [];
  const alan = (parca, ek) => {
    const m = parca.match(new RegExp('id="[^"]*_' + ek + '"[^>]*>([\\s\\S]*?)</span>', 'i'));
    return m ? decodeHtml(stripTags(m[1])).replace(/\s+/g, ' ').trim() : null;
  };
  for (const parca of String(html).split(/<tr[^>]*>\s*<td align="left" style="width:600px;">/i).slice(1)) {
    const no = (parca.match(/PopupJobDetails\((?:'|&#39;)(\d+)/) || [])[1];
    const pozisyon = decodeHtml(stripTags((parca.match(/PopupJobDetails[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || '')).replace(/\s+/g, ' ').trim();
    const kurum = alan(parca, 'ctlIsverenDL');
    const son = trDate(alan(parca, 'ctlSonBasvuruTarihi') || '');
    if (!no || !pozisyon || !kurum) continue;
    const yer = alan(parca, 'ctlCalismaYeriDL') || '';
    const ilM = yer.match(/Çalışma Yeri:\s*([^/)]+)/i);
    const adet = parseInt(alan(parca, 'Label9'), 10);
    out.push({
      anahtar: 'iskur-' + no,
      url: IS_ADRES,
      baslik: kurum + ' – ' + pozisyon,
      kurum: ILK_HARF(kurum),
      birim: 'İŞKUR ilan no: ' + no + [alan(parca, 'ctlCalismaPeriyotDL'), alan(parca, 'ctlCalismaSekliDL')].filter(Boolean).map((x) => ' · ' + x).join(''),
      kadro: pozisyon,
      kontenjan: Number.isInteger(adet) ? adet : null,
      il: ilM ? ILK_HARF(ilM[1].trim()) : null,
      sonBasvuru: son,
      kategori: 'isci',
    });
  }
  return out;
}

async function iskurCanli(ctx) {
  const ana = await get(IS_ADRES);
  await ctx.debug('iskur.html', ana.text);
  let alanlar = aspnetAlanlari(ana.text);
  alanlar.__EVENTTARGET = 'ctl04$ctlAcikIsPageCommand$CommandItem_Search';
  alanlar.__EVENTARGUMENT = '';
  alanlar['ctl04$IsyeriTuruRadios'] = 'kamuRadio';
  const tum = new Map();
  let toplam = null;
  for (let sayfa = 1; sayfa <= 30; sayfa++) {
    const sonuc = await get(IS_ADRES, {
      method: 'POST', timeout: 25000,
      headers: { 'content-type': 'application/x-www-form-urlencoded', referer: IS_ADRES },
      body: new URLSearchParams(alanlar).toString(),
    });
    if (sayfa === 1) await ctx.debug('iskur-kamu.html', sonuc.text);
    const satirlar = parseIskur(sonuc.text);
    satirlar.forEach((r) => tum.set(r.anahtar, r));
    const bilgi = sonuc.text.match(/\/\s*(\d+)\s*<a[^>]*btnChangeCurrentPage[\s\S]*?Toplam Kay[ıi]t:\s*(\d+)/i);
    const sayfaSayisi = bilgi ? parseInt(bilgi[1], 10) : 1;
    if (bilgi) toplam = parseInt(bilgi[2], 10);
    if (sayfa >= sayfaSayisi || !satirlar.length) break;
    alanlar = aspnetAlanlari(sonuc.text);
    alanlar.__EVENTTARGET = 'ctl04$ctlDataPagerDetay$btnNext';
    alanlar.__EVENTARGUMENT = '';
    alanlar['ctl04$IsyeriTuruRadios'] = 'kamuRadio';
  }
  if (toplam !== null && tum.size < toplam) ctx.rapor.not = 'Sitedeki ' + toplam + ' kayıttan ' + tum.size + ' tanesi okunabildi.';
  return [...tum.values()];
}

/* ---------- Kayıt ---------- */

export const KAYNAKLAR = [
  { id: 'kamuilan', ad: 'SBB Kamu İlanları', url: 'https://kamuilan.sbb.gov.tr/', canli: kamuIlanCanli, kayitli: (h) => /cbp_tmtimeline/.test(h) ? parseKamuIlanSBB(h) : parseGenelBaglantilar(h, 'https://kamuilan.sbb.gov.tr/', 'memur') },
  { id: 'kariyerkapisi', ad: 'Kariyer Kapısı İşe Alım', url: 'https://kariyerkapisi.gov.tr/isealim', canli: kariyerKapisiCanli, kayitli: (h) => (/<item>/i.test(h) ? parseKariyerKapisiRss(h) : parseKariyerKapisiDom(h)) },
  { id: 'iskur', ad: 'İŞKUR Açık İş İlanları', url: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx', canli: iskurCanli, kayitli: (h) => parseIskur(h) },
  { id: 'osym', ad: 'ÖSYM', url: 'https://www.osym.gov.tr/SinavGrubu/Menu/338', canli: osymCanli, kayitli: (h) => parseOsym(h) },
  { id: 'resmigazete', ad: 'Resmî Gazete', url: 'https://www.resmigazete.gov.tr/ilanlar', canli: resmiGazeteCanli, kayitli: (h) => parseResmiGazete(h) },
];

export { makeId };
