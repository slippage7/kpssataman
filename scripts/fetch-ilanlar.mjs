// Kaynak sitelerden ilanları çeker, public/data/ilanlar.json dosyasına yazar.
// Çalıştırma: node scripts/fetch-ilanlar.mjs   (Node 20+)
// Ham sayfalar debug/ klasörüne kaydedilir; bir kaynak bozulursa buradan ayarlanır.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const OUT = 'public/data/ilanlar.json';
const MANUEL = 'data/manuel.json';
const UA = 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0; +https://kpssataman.vercel.app)';
// Kaynaklardan biri yanıt vermezse tüm güncelleme işini kilitlemesin.
const safeFetch = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(12000) });

// Her kaynak: ilan listesi sayfası ve bağlantıların süzüleceği anahtar kelimeler.
const SOURCES = [
  { id: 'kamuilan', url: 'https://kamuilan.sbb.gov.tr/', base: 'https://kamuilan.sbb.gov.tr/' },
  { id: 'kariyerkapisi', url: 'https://kariyerkapisi.gov.tr/isealim', base: 'https://kariyerkapisi.gov.tr/' },
  { id: 'iskur', url: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx', base: 'https://esube.iskur.gov.tr/Istihdam/' },
  // ÖSYM'nin KPSS'ye özel duyuru arşivi; genel ana sayfadan daha hedefli.
  { id: 'osym', url: 'https://www.osym.gov.tr/SinavGrubu/Menu/338', base: 'https://www.osym.gov.tr/', pattern: /kpss.*(tercih|yerleştirme|kadro|pozisyon)|((tercih|yerleştirme).*)kpss/i },
  { id: 'resmigazete', url: 'https://www.resmigazete.gov.tr/ilanlar', base: 'https://www.resmigazete.gov.tr/', pattern: /(personel|memur|işçi|sözleşmeli|kamu görevlisi|kadro|alım|istihdam)/i },
];

const KEYWORDS = /(alım|alımı|ilan|personel|kadro|sözleşmeli|işçi|memur|sınav)/i;
const tr = (s) => s.toLocaleLowerCase('tr');
const MONTHS = { ocak:1, subat:2, mart:3, nisan:4, mayis:5, haziran:6, temmuz:7, agustos:8, eylul:9, ekim:10, kasim:11, aralik:12 };
function decodeHtml(s) {
  return String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&uuml;/gi, 'ü').replace(/&Uuml;/g, 'Ü')
    .replace(/&ouml;/gi, 'ö').replace(/&Ouml;/g, 'Ö').replace(/&ccedil;/gi, 'ç')
    .replace(/&Ccedil;/g, 'Ç').replace(/&gbreve;/gi, 'ğ').replace(/&Gbreve;/g, 'Ğ')
    .replace(/&scedil;/gi, 'ş').replace(/&Scedil;/g, 'Ş').replace(/&Iuml;/g, 'İ')
    .replace(/&inodot;/gi, 'ı');
}
function dateFromTitle(value) {
  const t = tr(decodeHtml(value));
  let m = t.match(/\b(\d{1,2})\s+([a-zçğıöşü]+)\s+(20\d{2})\b/i);
  if (!m) return null;
  const month = MONTHS[m[2].replace(/ı/g,'i').replace(/ğ/g,'g').replace(/ü/g,'u').replace(/ş/g,'s').replace(/ö/g,'o').replace(/ç/g,'c')];
  if (!month) return null;
  return new Date(Date.UTC(Number(m[3]), month - 1, Number(m[1]))).toISOString().slice(0,10);
}

const stripTags = (s) => s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim();

function levelOf(text) {
  const t = tr(text);
  if (/ön\s?lisans/.test(t)) return 'onlisans';
  if (/ortaöğretim|lise\b/.test(t)) return 'orta';
  if (/lisans/.test(t)) return 'lisans';
  return null;
}
function pointTypeOf(text) {
  const m = text.match(/\bKPSS\s*P\s?(\d{1,3})\b/i) || text.match(/\bP\s?(3|93|94|\d{1,2})\b/);
  return m ? 'P' + m[1] : null;
}
function cutoffOf(text) {
  const m = text.match(/\b([5-9]\d)[,.](\d{1,3})\b/);
  return m ? parseFloat(m[1] + '.' + m[2]) : null;
}
function deadlineOf(text) {
  const all = [...text.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/g)];
  if (!all.length) return null;
  const [, d, mo, y] = all[all.length - 1];
  return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

function extract(html, src) {
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/<a\s[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = decodeHtml(stripTags(m[2]));
    const relevance = src.pattern || KEYWORDS;
    if (text.length < 12 || text.length > 300 || !relevance.test(text)) continue;
    let url;
    try { url = new URL(m[1], src.base).toString(); } catch { continue; }
    if (/^(mailto|tel|javascript):/i.test(url) || seen.has(url)) continue;
    if (/\.(xls|xlsx|doc|docx|zip|rar|png|jpe?g)(\?|$)/i.test(url)) continue; // dosya bağlantıları ilan değildir
    seen.add(url);
    out.push({
      id: createHash('sha1').update(src.id + url).digest('hex').slice(0, 12),
      baslik: text,
      yayinTarihi: dateFromTitle(text),
      kurum: null,
      kaynak: src.id,
      il: null,
      kadro: null,
      ogrenim: levelOf(text),
      puanTuru: pointTypeOf(text),
      tabanPuan: cutoffOf(text),
      sonBasvuru: deadlineOf(text),
      url,
    });
  }
  return out;
}

function parseRss(xml, src) {
  const tag = (block, name) => {
    const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
    return m ? stripTags(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')) : '';
  };
  const out = [];
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const b = m[0];
    const baslik = tag(b, 'title');
    const link = tag(b, 'link') || tag(b, 'guid');
    if (!baslik || !link) continue;
    let url;
    try { url = new URL(link, src.base).toString(); } catch { continue; }
    const text = baslik + ' ' + tag(b, 'description');
    out.push({
      id: createHash('sha1').update(src.id + url).digest('hex').slice(0, 12),
      baslik,
      kurum: null,
      kaynak: src.id,
      il: null,
      kadro: null,
      ogrenim: levelOf(text),
      puanTuru: pointTypeOf(text),
      tabanPuan: cutoffOf(text),
      sonBasvuru: deadlineOf(tag(b, 'description')),
      url,
    });
  }
  return out;
}

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

async function main() {
  await mkdir('debug', { recursive: true });
  const found = [];
  const report = [];
  let okCount = 0;
  const successfulSources = new Set();

  for (const src of SOURCES) {
    try {
      const res = await safeFetch(src.url, { headers: { 'user-agent': UA, 'accept-language': 'tr-TR,tr;q=0.9' }, redirect: 'follow' });
      const html = await res.text();
      await writeFile(`debug/${src.id}.html`, html.slice(0, 150000));
      const items = res.ok ? extract(html, src) : [];
      report.push({
        kaynak: src.id,
        url: res.url,
        http: res.status,
        bayt: html.length,
        baslik: (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.trim() || null,
        scriptler: [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]).slice(0, 25),
        baglantiSayisi: [...html.matchAll(/<a\s[^>]*href/gi)].length,
        bulunanIlan: items.length,
        ornekler: items.slice(0, 5).map((i) => ({ baslik: i.baslik, url: i.url })),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      console.log(`${src.id}: ${items.length} ilgili bağlantı (HTTP ${res.status}, ${html.length} bayt)`);
      found.push(...items);
      if (src.id !== 'kariyerkapisi') successfulSources.add(src.id);
      okCount++;
    } catch (err) {
      report.push({ kaynak: src.id, url: src.url, hata: String(err.message) });
      console.error(`${src.id}: alınamadı -> ${err.message}`);
    }
  }
  // Kariyer Kapısı: ilanlar sayfada JS ile yüklenir; resmi RSS adresi ve ilan JS'i ayrıca denenir.
  try {
    const kk = 'https://kariyerkapisi.gov.tr';
    const rssRes = await safeFetch(kk + '/RSS/RssLinkiAl', { headers: { 'user-agent': UA }, redirect: 'follow' });
    const rssText = await rssRes.text();
    await writeFile('debug/kk-rss.txt', rssText.slice(0, 100000));
    const rssItems = rssRes.ok ? parseRss(rssText, { id: 'kariyerkapisi', base: kk + '/' }) : [];
    report.push({ kaynak: 'kariyerkapisi-rss', http: rssRes.status, bayt: rssText.length, tur: rssRes.headers.get('content-type'), bulunanIlan: rssItems.length, ornekler: rssItems.slice(0, 5).map((i) => ({ baslik: i.baslik, url: i.url })) });
    found.push(...rssItems);
    if (rssItems.length) okCount++;
    const infra = await safeFetch(kk + '/js/Infrastructure.ncmia0gyd4.js', { headers: { 'user-agent': UA } });
    await writeFile('debug/kk-infra.js', (await infra.text()).slice(0, 200000));
  } catch (err) {
    report.push({ kaynak: 'kariyerkapisi-rss', hata: String(err.message) });
  }

  // Kariyer Kapısı: sitenin kendi ilan listesinin kullandığı herkese açık JSON uç noktası.
  try {
    const kk = 'https://kariyerkapisi.gov.tr';
    const res = await safeFetch('https://api.kariyerkapisi.gov.tr/api/ilan/SearchIlanPublic', {
      method: 'POST',
      headers: { 'user-agent': UA, 'content-type': 'application/json', accept: 'application/json', origin: kk, referer: kk + '/isealim' },
      body: JSON.stringify({ krM_ID: 0, searchText: '', il: '0', ilanTuru: '0' }),
    });
    const text = await res.text();
    await writeFile('debug/kk-api.json', text.slice(0, 100000));
    let list = [];
    try { const j = JSON.parse(text); list = Array.isArray(j) ? j : []; } catch {}
    const items = list.filter((i) => i && i.ilanBaslik).map((i) => {
      const url = i.ilanTipi === 1 ? `${kk}/IlanDetay?i=${i.guid}` : i.basvuruLinki;
      const metin = [i.ilanBaslik, i.kurumAdi, i.birimAdi].join(' ');
      return {
        id: createHash('sha1').update('kariyerkapisi' + (i.guid || url)).digest('hex').slice(0, 12),
        baslik: decodeHtml(String(i.ilanBaslik).trim()),
        yayinTarihi: dateFromTitle(i.ilanBaslik),
        kurum: [i.kurumAdi, i.birimAdi].filter(Boolean).join(' / ') || null,
        kaynak: 'kariyerkapisi',
        il: null,
        kadro: null,
        ogrenim: levelOf(metin),
        puanTuru: pointTypeOf(metin),
        tabanPuan: cutoffOf(metin),
        sonBasvuru: i.bitTarih ? String(i.bitTarih).slice(0, 10) : null,
        url,
      };
    }).filter((i) => i.url && /^https?:/i.test(i.url));
    report.push({ kaynak: 'kariyerkapisi-api', http: res.status, bayt: text.length, tur: res.headers.get('content-type'), kayit: list.length, bulunanIlan: items.length, alanlar: list[0] ? Object.keys(list[0]) : null, ornekler: items.slice(0, 5).map((i) => ({ baslik: i.baslik, kurum: i.kurum, sonBasvuru: i.sonBasvuru, url: i.url })) });
    found.push(...items);
    if (res.ok) successfulSources.add('kariyerkapisi');
    if (items.length) okCount++;
  } catch (err) {
    report.push({ kaynak: 'kariyerkapisi-api', hata: String(err.message), neden: err.cause ? `${err.cause.code || ''} ${err.cause.message || err.cause}`.trim() : null });
  }
  await writeFile('debug/rapor.json', JSON.stringify(report, null, 2));
  const kaynakDurumlari = SOURCES.map((src) => {
    const main = report.find((r) => r.kaynak === src.id && typeof r.http === 'number');
    const api = src.id === 'kariyerkapisi' ? report.find((r) => r.kaynak === 'kariyerkapisi-api') : null;
    let mesaj = 'Kaynak kontrol edilemedi';
    let durum = 'error';
    if (src.id === 'kariyerkapisi') {
      if (api && api.http === 200) { mesaj = 'Kariyer Kapısı ilan servisine erişildi'; durum = 'ok'; }
      else { mesaj = 'Site açılıyor ancak ilan servisine erişilemiyor'; durum = 'error'; }
    } else if (main && main.http === 200) {
      if (src.id === 'osym') {
        const recent = found.filter((i) => i.kaynak === 'osym' && i.yayinTarihi && new Date(i.yayinTarihi).getTime() >= Date.now() - 90 * 86400000).length;
        mesaj = recent ? recent + ' yeni tarihli KPSS duyurusu bulundu' : 'Arşiv tarandı; son 90 günde yeni KPSS duyurusu bulunamadı';
        durum = 'ok';
      } else if (main.bulunanIlan > 0) { mesaj = main.bulunanIlan + ' bağlantı bulundu'; durum = 'ok'; }
      else { mesaj = 'Sayfaya erişildi ancak ilan listesi okunamadı'; durum = 'warn'; }
    } else if (main) {
      mesaj = main.hata || ('HTTP ' + main.http);
    } else {
      const err = report.find((r) => r.kaynak === src.id && r.hata);
      if (err) mesaj = err.hata;
    }
    return { id: src.id, durum, mesaj };
  });

  const old = await readJson(OUT, { guncelleme: null, ilanlar: [] });
  // Bu çalışmada ilan döndüren kaynakların eski kayıtları yenilenir; ilan döndürmeyen
  // (erişilemeyen) kaynakların eski kayıtları, örneğin yerel çalıştırmadan gelenler, korunur.
  const yenilenen = successfulSources;
  const dosyaBaglantisi = (i) => /\.(xls|xlsx|doc|docx|zip|rar|png|jpe?g)(\?|$)/i.test(i.url || '');

  // Yeni bulunanlarla eski kayıtları birleştir; elle eklenenler her zaman girer.
  const manuel = (await readJson(MANUEL, [])).map((i) => ({
    id: i.id || createHash('sha1').update('manuel' + i.url).digest('hex').slice(0, 12),
    kaynak: 'manuel',
    ...i,
  }));
  const byId = new Map();
  const korunan = old.ilanlar.filter((x) => x.kaynak !== 'manuel' && !yenilenen.has(x.kaynak));
  for (const i of [...korunan, ...found, ...manuel]) byId.set(i.id, { ...byId.get(i.id), ...i });

  const cutoff = Date.now() - 30 * 86400000;
  const osymCutoff = Date.now() - 90 * 86400000;
  const ilanlar = [...byId.values()]
    .filter((i) => i.url && !dosyaBaglantisi(i))
    .filter((i) => !i.sonBasvuru || new Date(i.sonBasvuru).getTime() >= cutoff)
    .filter((i) => i.kaynak !== 'osym' || (i.yayinTarihi && new Date(i.yayinTarihi).getTime() >= osymCutoff));

  const yeniVeri = found.length > 0 || manuel.length > 0;
  await writeFile(OUT, JSON.stringify({ guncelleme: new Date().toISOString(), kaynaklar: kaynakDurumlari, ilanlar }, null, 2) + '\n');
  console.log(`Toplam ${ilanlar.length} ilan yazıldı.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
