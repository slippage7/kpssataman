// Kamu İlan Takvimi'nden ek bilgi (öğrenim, KPSS, kontenjan). İzinle ve kaynak gösterilerek kullanılır.
import { takvimOku, TAKVIM } from '../scripts/lib/takvim.mjs';

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  try {
    const kayitlar = await takvimOku();
    res.setHeader('cache-control', 'public, s-maxage=3600, stale-while-revalidate=43200');
    res.status(200).send(JSON.stringify({ guncelleme: new Date().toISOString(), kaynak: TAKVIM, kayitlar }));
  } catch (e) {
    res.setHeader('cache-control', 'no-store');
    res.status(502).send(JSON.stringify({ hata: 'Ek bilgi kaynağı okunamadı: ' + (e.message || e) }));
  }
}
