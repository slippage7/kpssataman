export default async function handler(req, res) {
  const out = {}; const H = { 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0)' };
  try {
    const sayfa = await (await fetch('https://kariyerkapisi.gov.tr/RSS/RssLinkiAl', { headers: H, signal: AbortSignal.timeout(9000) })).text();
    const js = (sayfa.match(/\/js\/RSS\/RssLinkiAl[^"]+/) || [])[0]; out.js = js;
    if (js) out.kod = (await (await fetch('https://kariyerkapisi.gov.tr' + js, { headers: H, signal: AbortSignal.timeout(9000) })).text()).slice(0, 4000);
    else out.sayfa = sayfa.slice(0, 300);
  } catch (e) { out.hata = e.cause?.code || e.message; }
  res.setHeader('content-type', 'application/json'); res.status(200).send(JSON.stringify(out, null, 1));
}
