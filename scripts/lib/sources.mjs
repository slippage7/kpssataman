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

async function kariyerKapisiCanli(ctx) {
  const kk = 'https://kariyerkapisi.gov.tr';
  const ana = await get(kk + '/isealim');
  await ctx.debug('kariyerkapisi.html', ana.text);
  const res = await get('https://api.kariyerkapisi.gov.tr/api/ilan/SearchIlanPublic', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', origin: kk, referer: kk + '/isealim' },
    body: JSON.stringify({ krM_ID: 0, searchText: '', il: '0', ilanTuru: '0' }),
  });
  await ctx.debug('kk-api.json', res.text);
  let liste;
  try { liste = JSON.parse(res.text); } catch { throw new KaynakHatasi('Kariyer Kapısı ilan servisi beklenmeyen biçimde yanıt verdi.'); }
  if (!Array.isArray(liste)) throw new KaynakHatasi('Kariyer Kapısı ilan servisi liste döndürmedi.');
  ctx.rapor.alanlar = liste[0] ? Object.keys(liste[0]) : null;
  return liste.filter((i) => i && i.ilanBaslik).map(kariyerKapisiApiKaydi);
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

async function kamuIlanCanli(ctx) {
  const r = await get('https://kamuilan.sbb.gov.tr/');
  await ctx.debug('kamuilan.html', r.text);
  return parseGenelBaglantilar(r.text, r.url, 'memur');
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

async function resmiGazeteCanli(ctx) {
  const r = await get('https://www.resmigazete.gov.tr/ilanlar', { timeout: 25000 });
  await ctx.debug('resmigazete.html', r.text);
  return parseResmiGazete(r.text, r.url);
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

export function parseIskur(html, base = 'https://esube.iskur.gov.tr/Istihdam/') {
  return extractLinks(html, base, { anahtar: /./, enAz: 12 })
    .filter((l) => /Ilan|ilan/.test(l.url) && !/AcikIsIlanAra\.aspx/i.test(l.url) && !NAV.test(l.metin))
    .map((l) => ({ anahtar: l.url, url: l.url, baslik: decodeHtml(l.metin), kategori: 'isci' }));
}

async function iskurCanli(ctx) {
  const adres = 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx';
  const ana = await get(adres);
  await ctx.debug('iskur.html', ana.text);
  const alanlar = aspnetAlanlari(ana.text);
  alanlar.__EVENTTARGET = 'ctl04$ctlAcikIsPageCommand$CommandItem_Search';
  alanlar.__EVENTARGUMENT = '';
  alanlar['ctl04$IsyeriTuruRadios'] = 'kamuRadio';
  const sonuc = await get(adres, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', referer: adres },
    body: new URLSearchParams(alanlar).toString(),
  });
  await ctx.debug('iskur-kamu.html', sonuc.text);
  return parseIskur(sonuc.text, sonuc.url);
}

/* ---------- Kayıt ---------- */

export const KAYNAKLAR = [
  { id: 'kamuilan', ad: 'SBB Kamu İlanları', url: 'https://kamuilan.sbb.gov.tr/', canli: kamuIlanCanli, kayitli: (h) => parseGenelBaglantilar(h, 'https://kamuilan.sbb.gov.tr/', 'memur') },
  { id: 'kariyerkapisi', ad: 'Kariyer Kapısı İşe Alım', url: 'https://kariyerkapisi.gov.tr/isealim', canli: kariyerKapisiCanli, kayitli: (h) => parseKariyerKapisiDom(h) },
  { id: 'iskur', ad: 'İŞKUR Açık İş İlanları', url: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx', canli: iskurCanli, kayitli: (h) => parseIskur(h) },
  { id: 'osym', ad: 'ÖSYM', url: 'https://www.osym.gov.tr/SinavGrubu/Menu/338', canli: osymCanli, kayitli: (h) => parseOsym(h) },
  { id: 'resmigazete', ad: 'Resmî Gazete', url: 'https://www.resmigazete.gov.tr/ilanlar', canli: resmiGazeteCanli, kayitli: (h) => parseResmiGazete(h) },
];

export { makeId };
