// İlan deposu: yeni çekimi eskiyle birleştirir, mükerrerleri eler, süresi dolanı arşive taşır.
import { norm, istanbulToday } from './common.mjs';

// Kaynak öncelik sırası: aynı ilan birden fazla kaynakta çıkarsa önceki kaynak esas alınır.
export const ONCELIK = ['kamuilan', 'kariyerkapisi', 'resmigazete', 'iskur', 'osym', 'manuel'];
const oncelik = (k) => { const i = ONCELIK.indexOf(k); return i < 0 ? 99 : i; };
const dedupAnahtari = (i) => norm(i.kurum) + '|' + norm(i.baslik) + '|' + (i.sonBasvuru || '');

const doldur = (eski, yeni) => {
  const out = { ...eski };
  for (const [k, v] of Object.entries(yeni)) {
    if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) out[k] = v;
  }
  return out;
};

/*
 * girdi:
 *  eski: { ilanlar: [], arsiv: [] }
 *  yeni: normalize edilmiş kayıtlar
 *  basarili: bu çalışmada başarıyla okunan kaynakların adları (Set)
 *  simdi: Date
 */
export function birlestir({ eski, yeni, basarili, simdi = new Date(), eskiGunSiniri = 30 }) {
  const iso = simdi.toISOString();
  const bugun = istanbulToday(simdi);
  const harita = new Map();
  for (const i of eski.ilanlar || []) harita.set(i.id, i);
  const arsiv = new Map((eski.arsiv || []).map((i) => [i.id, i]));
  const gorulen = new Set();
  let yeniSayisi = 0, mukerrer = 0;

  for (const n of yeni) {
    gorulen.add(n.id);
    const onceki = harita.get(n.id) || arsiv.get(n.id);
    if (onceki) {
      harita.set(n.id, { ...doldur(onceki, n), ilkGorulme: onceki.ilkGorulme, sonKontrol: iso, arsivNedeni: undefined });
      arsiv.delete(n.id);
    } else {
      yeniSayisi++;
      harita.set(n.id, { ...n, ilkGorulme: iso, sonKontrol: iso });
    }
  }

  // Başarıyla okunan kaynakta artık görünmeyen eski ilanlar: kaynaktan kaldırılmış sayılır.
  for (const [id, i] of harita) {
    if (!gorulen.has(id) && i.kaynak !== 'manuel' && basarili.has(i.kaynak)) {
      arsiv.set(id, { ...i, arsivNedeni: 'kaynaktan kaldırıldı', arsivTarihi: iso });
      harita.delete(id);
    }
  }

  // Aynı ilan farklı kaynaklarda: öncelikli olanı tut, kaynakları birleştir.
  const grup = new Map();
  for (const i of harita.values()) {
    const a = dedupAnahtari(i);
    if (!grup.has(a)) grup.set(a, []);
    grup.get(a).push(i);
  }
  for (const liste of grup.values()) {
    if (liste.length < 2) continue;
    // Aynı kaynağın birden çok kaydı ayrı ilandır (örn. farklı ilçe/ilan no). Yalnızca kaynak başına tek kayıt varsa birleştir.
    if (new Set(liste.map((x) => x.kaynak)).size !== liste.length) continue;
    liste.sort((a, b) => oncelik(a.kaynak) - oncelik(b.kaynak));
    const [ana, ...digerleri] = liste;
    for (const d of digerleri) {
      ana.kaynaklar = [...new Set([...(ana.kaynaklar || [ana.kaynak]), ...(d.kaynaklar || [d.kaynak])])];
      ana.ilkGorulme = ana.ilkGorulme < d.ilkGorulme ? ana.ilkGorulme : d.ilkGorulme;
      harita.delete(d.id);
      mukerrer++;
    }
  }

  // Süresi dolanlar arşive; tarihi olmayıp uzun süredir doğrulanmayanlar da arşive.
  const sinir = simdi.getTime() - eskiGunSiniri * 86400000;
  for (const [id, i] of harita) {
    if (i.sonBasvuru && i.sonBasvuru < bugun) {
      arsiv.set(id, { ...i, arsivNedeni: 'başvuru süresi doldu', arsivTarihi: iso });
      harita.delete(id);
    } else if (!i.sonBasvuru && new Date(i.sonKontrol).getTime() < sinir) {
      arsiv.set(id, { ...i, arsivNedeni: 'uzun süredir doğrulanamadı', arsivTarihi: iso });
      harita.delete(id);
    }
  }

  const sirala = (a, b) => (a.sonBasvuru || '9999') < (b.sonBasvuru || '9999') ? -1 : 1;
  return {
    ilanlar: [...harita.values()].sort(sirala),
    arsiv: [...arsiv.values()].sort((a, b) => (a.arsivTarihi || '') < (b.arsivTarihi || '') ? 1 : -1).slice(0, 5000),
    istatistik: { yeni: yeniSayisi, mukerrer, aktif: harita.size, arsiv: arsiv.size },
  };
}
