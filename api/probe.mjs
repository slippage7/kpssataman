// Geçici tanılama
import { get, aspnetAlanlari } from '../scripts/lib/sources.mjs';
export default async function handler(req, res) {
  const out = { bolge: process.env.VERCEL_REGION };
  try {
    const adres = 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx';
    const ana = await get(adres);
    const a = aspnetAlanlari(ana.text);
    a.__EVENTTARGET = 'ctl04$ctlAcikIsPageCommand$CommandItem_Search'; a.__EVENTARGUMENT = '';
    a['ctl04$IsyeriTuruRadios'] = 'kamuRadio';
    const r = await get(adres, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', referer: adres }, body: new URLSearchParams(a).toString() });
    const t = r.text; const i = t.indexOf('divAcikIsAramaGrid');
    out.uzunluk = t.length; out.alanSayisi = Object.keys(a).length;
    out.satir = (t.match(/ctlSonBasvuruTarihi/g) || []).length;
    const j = t.indexOf('ctlDataPagerDetay'); out.pager = t.slice(j - 100, j + 1800).replace(/\s+/g, ' ');
    out.toplam = (t.match(/[^>]{0,60}(kayıt|ilan)[^<]{0,60}bulun[^<]{0,40}/i) || [])[0];
    const k = t.indexOf('ctl02_ctlSonBasvuruTarihi'); out.satirSonu = t.slice(k, k + 900).replace(/\s+/g, ' ');
  } catch (e) { out.hata = e.message; }
  res.setHeader('content-type', 'application/json');
  res.status(200).send(JSON.stringify(out, null, 1));
}
