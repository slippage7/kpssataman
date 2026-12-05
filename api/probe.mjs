export default async function handler(req, res) {
  const out = {};
  try {
    const r = await fetch('https://kariyerkapisi.gov.tr/RSS', { headers: { 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0)' }, signal: AbortSignal.timeout(12000) });
    const t = await r.text();
    out.durum = r.status; out.tur = r.headers.get('content-type'); out.uzunluk = t.length; out.itemSayisi = (t.match(/<item>/g) || []).length; out.bas = t.slice(0, 3000);
  } catch (e) { out.hata = e.cause?.code || e.message; }
  res.setHeader('content-type', 'application/json'); res.status(200).send(JSON.stringify(out, null, 1));
}
