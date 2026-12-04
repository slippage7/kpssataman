// Geçici tanılama
export default async function handler(req, res) {
  const out = { bolge: process.env.VERCEL_REGION };
  try {
    const r = await fetch('https://api.kariyerkapisi.gov.tr/api/ilan/SearchIlanPublic', {
      method: 'POST', signal: AbortSignal.timeout(9000),
      headers: { 'content-type': 'application/json', accept: 'application/json', origin: 'https://kariyerkapisi.gov.tr', referer: 'https://kariyerkapisi.gov.tr/isealim', 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0)' },
      body: JSON.stringify({ krM_ID: 0, searchText: '', il: '0', ilanTuru: '0' }),
    });
    const t = await r.text();
    out.durum = r.status; out.uzunluk = t.length;
    try { const j = JSON.parse(t); out.adet = j.length; out.alanlar = j[0] && Object.keys(j[0]); out.ornek = j.slice(0, 2); } catch { out.ham = t.slice(0, 200); }
  } catch (e) { out.hata = e.cause?.code || e.name; }
  res.setHeader('content-type', 'application/json');
  res.status(200).send(JSON.stringify(out, null, 1));
}
