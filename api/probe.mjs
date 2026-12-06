// Geçici tanı ucu: ilan detayının sunucudan okunup okunamadığını gösterir. İş bitince silinecek.
const guid = '30316ddf-e3f1-47a3-8bed-5b994ccd26f4';
const dene = async (ad, url, opt = {}) => {
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
    const r = await fetch(url, { ...opt, signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot)', ...(opt.headers || {}) } });
    clearTimeout(t);
    const x = await r.text();
    return { ad, durum: r.status, ctype: r.headers.get('content-type'), cors: r.headers.get('access-control-allow-origin'), uzunluk: x.length, bas: x.slice(0, 1500) };
  } catch (e) { return { ad, hata: String(e.message || e) }; }
};
export default async function handler(req, res) {
  const post = (g) => ({ method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ ilanGuid: g }) });
  const sonuc = await Promise.all([
    dene('api-preview', 'https://api.kariyerkapisi.gov.tr/api/ilan/GetIlanPreviewPublic', post(guid)),
    dene('api-cors-opt', 'https://api.kariyerkapisi.gov.tr/api/ilan/GetIlanPreviewPublic', { method: 'OPTIONS', headers: { origin: 'https://kpssataman.vercel.app', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } }),
    dene('sayfa', 'https://kariyerkapisi.gov.tr/IlanDetay?i=' + guid),
    dene('rss', 'https://kariyerkapisi.gov.tr/RSS'),
  ]);
  res.setHeader('cache-control', 'no-store');
  res.status(200).json(sonuc);
}
