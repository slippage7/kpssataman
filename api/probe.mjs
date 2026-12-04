// Geçici tanılama
import { KAYNAKLAR } from '../scripts/lib/sources.mjs';
export default async function handler(req, res) {
  const out = {};
  try {
    const k = KAYNAKLAR.find((x) => x.id === 'iskur');
    const ctx = { rapor: {}, debug: async () => {} };
    const l = await k.canli(ctx);
    out.adet = l.length; out.rapor = ctx.rapor; out.ornek = l.slice(0, 3); out.sonlar = l.slice(-2);
    out.tarihsiz = l.filter((x) => !x.sonBasvuru).length;
  } catch (e) { out.hata = e.message; }
  res.setHeader('content-type', 'application/json');
  res.status(200).send(JSON.stringify(out, null, 1));
}
