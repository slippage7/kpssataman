// Kamu İlan Takvimi (kamuilantakvimi.com) ek bilgi okuyucusu.
// Site sahibinden izin alınarak kullanılır. Yalnızca herkese açık /ilanlar listesi okunur (robots.txt buna izin verir),
// az sayıda istek yapılır ve her alan kaynak gösterilerek yayımlanır. Bu veri resmî kaynağın yerine geçmez.
import { decodeHtml, stripTags, trDate, levelsOf, pointTypeOf } from './common.mjs';

export const TAKVIM = { ad: 'Kamu İlan Takvimi', url: 'https://www.kamuilantakvimi.com' };
const UA = 'KPSSAtamanBot/1.0 (+https://kpssataman.vercel.app; izinli ek bilgi okuma)';

const metin = (s) => decodeHtml(stripTags(s || '')).replace(/\s+/g, ' ').trim();

export function parseTakvim(html) {
  const parcalar = String(html).split(/<article class="job-news-card"/).slice(1);
  const out = [];
  for (const p of parcalar) {
    const yol = (p.match(/<h3 class="job-news-card__title">\s*<a href="(\/ilanlar\/[^"]+)"/) || [])[1];
    if (!yol) continue;
    const baslik = metin((p.match(/<h3 class="job-news-card__title">\s*<a [^>]*>([\s\S]*?)<\/a>/) || [])[1]);
    const kurum = metin((p.match(/job-news-card__institution">[\s\S]*?<span>([\s\S]*?)<\/span>/) || [])[1]);
    const il = metin((p.match(/job-location-badge">([\s\S]*?)<\/span>/) || [])[1]);
    const etiketler = [...p.matchAll(/<span class="job-meta-tag[^"]*">([\s\S]*?)<\/span>/g)].map((m) => ({ ikon: (m[1].match(/bi-([a-z-]+)/) || [])[1] || '', metin: metin(m[1]) }));
    const kisi = etiketler.map((e) => e.metin.match(/^(\d[\d.]*)\s*Kişi/i)).find(Boolean);
    const egitim = (etiketler.find((e) => e.ikon.startsWith('mortarboard')) || {}).metin || null;
    const kpss = (etiketler.find((e) => e.ikon.startsWith('award')) || {}).metin || null;
    const son = trDate(metin((p.match(/deadline-date">([\s\S]*?)<\/strong>/) || [])[1]));
    const kpssBelirsiz = !kpss || /belirtilmemi/i.test(kpss);
    out.push({
      url: TAKVIM.url + yol, baslik, kurum, il: il || null,
      kontenjan: kisi ? Number(kisi[1].replace(/\./g, '')) : null,
      ogrenimMetin: egitim, ogrenim: egitim ? levelsOf(egitim) : null,
      kpssMetin: kpss, puanTuru: kpssBelirsiz ? null : pointTypeOf(kpss),
      kpssGerekmiyor: !kpssBelirsiz && /gerek(mi|me)|aranm|yok|şartı\s*yok|kpss'?siz/i.test(kpss) && !pointTypeOf(kpss),
      sonBasvuru: son,
    });
  }
  return out;
}

async function sayfaAl(yol) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
  try {
    const r = await fetch(TAKVIM.url + yol, { headers: { 'user-agent': UA, accept: 'text/html' }, signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}

// En fazla 3 sayfa (48'er ilan) okunur: yalnızca açık, süresi geçmemiş ilanlar.
export async function takvimOku() {
  const kayitlar = [];
  for (let sayfa = 1; sayfa <= 3; sayfa++) {
    const html = await sayfaAl(`/ilanlar?OpenOnly=true&Sort=end-date&PageSize=48&Page=${sayfa}`);
    const liste = parseTakvim(html);
    kayitlar.push(...liste);
    if (liste.length < 48 || !/Page=\d+"[^>]*aria-label="Sonraki sayfa"/.test(html) || /class="disabled"[^>]*aria-label="Sonraki sayfa"/.test(html)) break;
  }
  return kayitlar;
}
