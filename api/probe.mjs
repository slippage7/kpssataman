// Geçici tanı ucu (silinecek).
const guid = '30316ddf-e3f1-47a3-8bed-5b994ccd26f4';
export default async function handler(req, res) {
  const r = await fetch('https://kariyerkapisi.gov.tr/IlanDetay?i=' + guid, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; KPSSAtamanBot)' } });
  const x = await r.text();
  const i = x.indexOf('</head>');
  res.setHeader('cache-control', 'no-store');
  res.status(200).json({ durum: r.status, govde: x.slice(i, i + 9000) });
}
