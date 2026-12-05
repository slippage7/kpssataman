export default async function handler(req, res) {
  const out = {}; const H = { 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0)' };
  try {
    const js = await (await fetch('https://kariyerkapisi.gov.tr/js/IlanDetay/IlanDetayV1.0tu8nwlqr5.js', { headers: H, signal: AbortSignal.timeout(9000) })).text();
    out.uzunluk = js.length; out.kod = js.slice(0, 9000);
  } catch (e) { out.hata = e.cause?.code || e.message; }
  res.setHeader('content-type', 'application/json'); res.status(200).send(JSON.stringify(out));
}
