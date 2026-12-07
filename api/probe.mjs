// Geçici tanı ucu (silinecek).
const B = 'https://www.kamuilantakvimi.com';
const al = async (yol) => {
  try { const r = await fetch(B + yol, { headers: { 'user-agent': 'KPSSAtamanBot/1.0 (+https://kpssataman.vercel.app)' } }); const t = await r.text(); return { yol, durum: r.status, uzunluk: t.length, metin: t }; }
  catch (e) { return { yol, hata: String(e.message || e) }; }
};
export default async function handler(req, res) {
  const q = req.query || {};
  const yol = q.yol || '/robots.txt';
  const r = await al(yol);
  const n = Number(q.n || 6000);
  const govde = (r.metin || '');
  const i0 = q.ara ? govde.indexOf(q.ara) : 0;
  const bas = Math.max(i0, 0) + Number(q.bas || 0);
  res.setHeader('cache-control', 'no-store');
  res.status(200).json({ yol: r.yol, durum: r.durum, hata: r.hata, uzunluk: r.uzunluk, parca: govde.slice(bas, bas + n) });
}
