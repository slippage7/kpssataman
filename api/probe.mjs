export default async function handler(req, res) {
  const out = {}; const H = { 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot/1.0)' };
  try {
    const r = await fetch('https://kariyerkapisi.gov.tr/IlanDetay?i=0dee67ed-656b-4fa2-9ffd-deb7672253b8', { headers: H, signal: AbortSignal.timeout(12000) });
    const t = await r.text(); out.durum = r.status; out.uzunluk = t.length;
    const govde = t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    out.metin = govde.slice(0, 2500);
    out.scriptler = [...t.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]).slice(0, 12);
    out.inline = [...t.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1].trim().slice(0, 500)).filter(Boolean).slice(0, 4);
  } catch (e) { out.hata = e.cause?.code || e.message; }
  res.setHeader('content-type', 'application/json'); res.status(200).send(JSON.stringify(out, null, 1));
}
