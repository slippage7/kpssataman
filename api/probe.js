// Geçici tanılama: bu sunucu bölgesinden kaynaklara erişilebiliyor mu? Sadece durum kodu ve ilk baytlar döner.
const HEDEFLER = {
  kamuilan: 'https://kamuilan.sbb.gov.tr/',
  kariyerkapisi: 'https://kariyerkapisi.gov.tr/isealim',
  iskur: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx',
  resmigazete: 'https://www.resmigazete.gov.tr/ilanlar',
};
export default async function handler(req, res) {
  const out = { bolge: process.env.VERCEL_REGION, sonuc: {} };
  await Promise.all(Object.entries(HEDEFLER).map(async ([id, url]) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0)' } });
      const t = await r.text();
      out.sonuc[id] = { durum: r.status, uzunluk: t.length, kisit: /Geographic Restriction/i.test(t), ornek: t.replace(/\s+/g, ' ').slice(0, 120) };
    } catch (e) { out.sonuc[id] = { hata: e.cause?.code || e.name }; }
  }));
  res.setHeader('content-type', 'application/json');
  res.status(200).send(JSON.stringify(out, null, 1));
}
