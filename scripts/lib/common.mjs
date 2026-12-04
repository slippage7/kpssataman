// Çekicinin ortak yardımcıları: metinden alan çıkarma, kimlik üretme, doğrulama.
import { createHash } from 'node:crypto';

export const tr = (s) => String(s ?? '').toLocaleLowerCase('tr');
export const norm = (s) => tr(s).replace(/[^a-z0-9çğıöşü\s]/g, ' ').replace(/\s+/g, ' ').trim();

export const istanbulToday = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

export function decodeHtml(s) {
  return String(s ?? '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&apos;/gi, "'")
    .replace(/&uuml;/g, 'ü').replace(/&Uuml;/g, 'Ü').replace(/&ouml;/g, 'ö').replace(/&Ouml;/g, 'Ö')
    .replace(/&ccedil;/g, 'ç').replace(/&Ccedil;/g, 'Ç').replace(/&amp;/gi, '&');
}

const AYLAR = { ocak: 1, subat: 2, mart: 3, nisan: 4, mayis: 5, haziran: 6, temmuz: 7, agustos: 8, eylul: 9, ekim: 10, kasim: 11, aralik: 12 };
const asciiTr = (s) => String(s).toLowerCase().replace(/ı/g, 'i').replace(/İ/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c');

// "15.12.2026", "15/12/2026" veya "15 Aralık 2026" biçimindeki ilk geçerli tarihi ISO olarak döner.
export function trDate(text) {
  const t = String(text ?? '');
  let m = t.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/);
  if (m && validDate(m[3], m[2], m[1])) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/\b(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(20\d{2})\b/);
  if (m) {
    const ay = AYLAR[asciiTr(m[2])];
    if (ay && validDate(m[3], ay, m[1])) return `${m[3]}-${String(ay).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

export function stripTags(s) {
  return String(s ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ').trim();
}

export const makeId = (kaynak, anahtar) => createHash('sha1').update(kaynak + '|' + anahtar).digest('hex').slice(0, 12);

export const isFileUrl = (u) => /\.(xls|xlsx|doc|docx|pdf|zip|rar|png|jpe?g)(\?|$)/i.test(u || '');

export function levelsOf(text) {
  const t = tr(text).replace(/ön\s?lisans/g, ' ÖNLISANS ');
  const out = [];
  if (/ortaöğretim|\blise\b|ilköğretim/.test(t)) out.push('orta');
  if (/ÖNLISANS/.test(t)) out.push('onlisans');
  if (/lisans(?!üstü)/.test(t.replace(/ÖNLISANS/g, ' '))) out.push('lisans');
  return out.length ? out : null;
}

export function pointTypeOf(text) {
  const m = String(text ?? '').match(/\bKPSS\s*[-(]?\s*P\s?(\d{1,3})\b/i) || String(text ?? '').match(/\bP\s?(\d{1,3})\s*puan/i);
  return m ? 'P' + m[1] : null;
}

export function cutoffOf(text) {
  const m = String(text ?? '').match(/(?:taban\s*puan|en\s*az|asgari|minimum)\D{0,25}?\b([4-9]\d(?:[.,]\d{1,5})?)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return n >= 40 && n <= 100 ? n : null;
}

export function validDate(y, mo, d) {
  const dt = new Date(Date.UTC(+y, +mo - 1, +d));
  return dt.getUTCFullYear() === +y && dt.getUTCMonth() === +mo - 1 && dt.getUTCDate() === +d;
}

// Yalnızca "son başvuru / bitiş" bağlamındaki tarihi alır; bağlam yoksa tahmin etmez.
export function deadlineOf(text) {
  const m = String(text ?? '').match(/(?:son\s*başvuru|başvuru\s*bitiş|başvurular?\s*en\s*geç|bitiş\s*tarihi)\D{0,30}(\d{1,2})[./](\d{1,2})[./](20\d{2})/i);
  if (!m || !validDate(m[3], m[2], m[1])) return null;
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export function isoDate(v) {
  if (!v) return null;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m && validDate(m[1], m[2], m[3]) ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// Yalnızca "N ... alınacak/alınacaktır" gibi açık ifadelerde kontenjan döner.
export function kontenjanOf(text) {
  const m = String(text ?? '').match(/\b(\d{1,4})\s*(?:\([^)]*\)\s*)?(?:adet\s+|kişi\s+)?(?:[\wçğıöşüÇĞİÖŞÜ]+\s+){0,3}(?:alınacaktır|alınacak)\b/i);
  return m ? parseInt(m[1], 10) : null;
}

export function kategoriOf(text, varsayilan = null) {
  const t = tr(text);
  if (/üniversite/.test(t)) return 'universite';
  if (/belediye/.test(t)) return 'belediye';
  if (/sürekli işçi|geçici işçi|\bişçi\b/.test(t)) return 'isci';
  if (/sözleşmeli/.test(t)) return 'sozlesmeli';
  if (/bakanlığ|bakanlık/.test(t)) return 'bakanlik';
  if (/merkezi atama|kpss.{0,20}tercih|tercih kılavuz/.test(t)) return 'merkezi';
  if (/memur|\bkadro\b/.test(t)) return 'memur';
  return varsayilan || 'diger';
}

export function extractLinks(html, base, { anahtar = /./, enAz = 15, enCok = 300 } = {}) {
  const out = [];
  const seen = new Set();
  for (const m of String(html).matchAll(/<a\s[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const metin = stripTags(m[2]);
    if (metin.length < enAz || metin.length > enCok || !anahtar.test(metin)) continue;
    let url;
    try { url = new URL(m[1].replace(/&amp;/g, '&'), base).toString(); } catch { continue; }
    if (!/^https?:/i.test(url) || isFileUrl(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({ metin, url });
  }
  return out;
}

// Ham kaydı tek biçime getirir. Bilinmeyen alan null kalır, hiçbir değer uydurulmaz.
export function normalizeIlan(raw, kaynak) {
  const baslik = raw.baslik ? stripTags(raw.baslik) : '';
  const url = raw.url || null;
  return {
    id: makeId(kaynak, raw.anahtar || url || baslik),
    kaynak,
    kaynaklar: [kaynak],
    url,
    basvuruUrl: raw.basvuruUrl || null,
    baslik,
    kurum: raw.kurum || null,
    birim: raw.birim || null,
    kadro: raw.kadro || null,
    kontenjan: Number.isInteger(raw.kontenjan) ? raw.kontenjan : null,
    ogrenim: raw.ogrenim && raw.ogrenim.length ? [].concat(raw.ogrenim) : null,
    bolumler: raw.bolumler && raw.bolumler.length ? raw.bolumler : null,
    puanTuru: raw.puanTuru || null,
    tabanPuan: typeof raw.tabanPuan === 'number' ? raw.tabanPuan : null,
    nitelikKodlari: raw.nitelikKodlari && raw.nitelikKodlari.length ? raw.nitelikKodlari : null,
    sartlar: raw.sartlar || null,
    sartlarDogrulandi: raw.sartlarDogrulandi === true,
    il: raw.il || null,
    kategori: raw.kategori || 'diger',
    yayinTarihi: isoDate(raw.yayinTarihi),
    baslangicTarihi: isoDate(raw.baslangicTarihi),
    sonBasvuru: isoDate(raw.sonBasvuru),
  };
}

// Doğrulanamayan kayıtlar yayına girmez. Neden döner.
export function gecersizNeden(i) {
  if (!i.url || !/^https?:\/\//i.test(i.url)) return 'resmi bağlantı yok';
  if (isFileUrl(i.url)) return 'dosya bağlantısı';
  if (!i.baslik || i.baslik.length < 8) return 'başlık eksik';
  return null;
}
