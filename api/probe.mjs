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
    out.grid = t.slice(i, i + 3500).replace(/\s+/g, ' ');
  } catch (e) { out.hata = e.message; }
  res.setHeader('content-type', 'application/json');
  res.status(200).send(JSON.stringify(out, null, 1));
}
