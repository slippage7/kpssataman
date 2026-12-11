// Ek bilgi eşleştirme: resmî kaynaktan okunamayan alanlar, izinle kullanılan Kamu İlan Takvimi kayıtlarından tamamlanır.
// Eşleşme tutucudur: kurum adı uyuşmalı, tarih ve kontenjan çelişmemeli, eşleşme tek olmalıdır. Emin olunamazsa hiçbir şey eklenmez.
(function (root, fabrika) {
  if (typeof module === 'object' && module.exports) module.exports = fabrika();
  else root.KPSSEk = fabrika();
})(typeof self !== 'undefined' ? self : this, function () {
  const kucuk = (s) => String(s == null ? '' : s).replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr');
  const GENEL = /belediyebaşkanlığı|belediye başkanlığı|genel müdürlüğü|başkanlığı|rektörlüğü|müdürlüğü|belediye başkanlığı|bakanlığı|a\.ş\.|\(.*?\)/g;
  const sadelestir = (s) => kucuk(s).replace(GENEL, ' ').replace(/[^a-z0-9çğıöşü]/g, '');
  const kelimeler = (s) => kucuk(s).replace(/[^a-z0-9çğıöşü\s]/g, ' ').split(/\s+/).filter((k) => k.length >= 4);
  const DURAK = new Set(['alım', 'alımı', 'alacak', 'personel', 'ilanı', 'sözleşmeli', 'sürekli', 'adet', 'kişi', '2026', '2027']);

  function kurumEsles(a, r) {
    const x = sadelestir(a.kurum), y = sadelestir(r.kurum);
    if (x.length < 6 || y.length < 6) return false;
    if (x === y) return true;
    // Üst kurum, alt biriminin kaydına eşlenmesin (ör. "Tarım ve Orman Bakanlığı" ≠ "…Doğa Koruma ve Millî Parklar Genel Müdürlüğü"):
    // biri ötekini içeriyorsa kısa olan uzunun en az %60'ı kadar olmalı.
    const kisa = x.length < y.length ? x : y, uzun = x.length < y.length ? y : x;
    return uzun.includes(kisa) && kisa.length / uzun.length >= 0.6;
  }
  // Başlık ortaklığı yalnızca kadro/meslek sözcüklerine bakar; kurum adındaki sözcükler sayılmaz.
  function baslikOrtak(a, r) {
    const kurumKel = new Set(kelimeler([a.kurum, r.kurum].join(' ')).map((k) => k.slice(0, 5)));
    const uygun = (k) => !DURAK.has(k) && !kurumKel.has(k.slice(0, 5));
    const A = new Set(kelimeler([a.baslik, a.kadro].join(' ')).filter(uygun));
    return kelimeler(r.baslik).filter((k) => uygun(k) && [...A].some((z) => z.startsWith(k.slice(0, 5)) || k.startsWith(z.slice(0, 5)))).length;
  }

  function esle(ilanlar, kayitlar) {
    const secim = new Map(); // ilan indeksi -> kayıt
    ilanlar.forEach((a, i) => {
      let adaylar = kayitlar.filter((r) => kurumEsles(a, r)
        && !(a.sonBasvuru && r.sonBasvuru && a.sonBasvuru !== r.sonBasvuru)
        && !(Number.isInteger(a.kontenjan) && Number.isInteger(r.kontenjan) && a.kontenjan !== r.kontenjan));
      // Doğrulanacak sayı ya da tarih yoksa, tek aday bile olsa kadro/meslek sözcüğü uyuşmalı.
      if (adaylar.length === 1 && !Number.isInteger(a.kontenjan) && !a.sonBasvuru && baslikOrtak(a, adaylar[0]) === 0) adaylar = [];
      if (adaylar.length > 1) {
        const dar = adaylar.filter((r) => (Number.isInteger(a.kontenjan) && a.kontenjan === r.kontenjan) || baslikOrtak(a, r) > 0);
        adaylar = dar;
      }
      if (adaylar.length === 1) secim.set(i, adaylar[0]);
    });
    // Bir kayıt birden çok ilana düşüyorsa yalnızca kontenjanı birebir tutanlar kalır; yine de birden çoksa hiçbiri.
    const sayac = new Map();
    secim.forEach((r) => sayac.set(r, (sayac.get(r) || 0) + 1));
    secim.forEach((r, i) => {
      if (sayac.get(r) > 1) {
        const tutan = [...secim].filter(([, q]) => q === r).filter(([j]) => Number.isInteger(ilanlar[j].kontenjan) && ilanlar[j].kontenjan === r.kontenjan);
        if (!(tutan.length === 1 && tutan[0][0] === i)) secim.delete(i);
      }
    });
    // Kaynak, birleşik bir ilanı (ör. "4 Engelli ve Eski Hükümlü İşçi") bizde ayrı ilanlar olarak vermiş olabilir.
    // Aynı kurumda, kadro sözcüklerinin tamamı başlıkta geçen ve kontenjanları toplamı kaydın kontenjanına eşit olan ilanlar birlikte eşlenir.
    const kadroTamam = (a, r) => {
      const k = kelimeler(a.kadro).filter((w) => !DURAK.has(w));
      const b = kucuk(r.baslik);
      return k.length > 0 && k.every((w) => b.includes(w.slice(0, 5)));
    };
    const grup = new Map();
    ilanlar.forEach((a, i) => {
      if (secim.has(i) || !Number.isInteger(a.kontenjan) || !a.kadro) return;
      const adaylar = kayitlar.filter((r) => kurumEsles(a, r) && Number.isInteger(r.kontenjan)
        && !(a.sonBasvuru && r.sonBasvuru && a.sonBasvuru !== r.sonBasvuru) && kadroTamam(a, r));
      if (adaylar.length !== 1) return;
      if (!grup.has(adaylar[0])) grup.set(adaylar[0], []);
      grup.get(adaylar[0]).push(i);
    });
    grup.forEach((idx, r) => {
      const kullanilmis = [...secim.values()].includes(r);
      if (!kullanilmis && idx.length > 1 && idx.reduce((t, i) => t + ilanlar[i].kontenjan, 0) === r.kontenjan) idx.forEach((i) => secim.set(i, r));
    });
    return secim;
  }

  // Kaydın puan türleri: çözümlenmiş alan ya da KPSS metni ("KPSSP3", "P3 / P93"). "P1,2,3" gibi kısmi listeler alınmaz.
  function puanlar(r) {
    const metin = String(r.kpssMetin || '').replace(/KPSS/gi, ' ');
    const bulunan = [];
    let m; const re = /\bP\s?(\d{1,3})(?![\d,])/gi;
    while ((m = re.exec(metin))) { const t = 'P' + m[1]; if (!bulunan.includes(t)) bulunan.push(t); }
    if (!bulunan.length && r.puanTuru) bulunan.push(r.puanTuru);
    return bulunan;
  }

  // İlanları kopyalar, eksik alanları tamamlar ve hangi alanların nereden geldiğini işaretler.
  function uygula(ilanlar, kayitlar, kaynak) {
    const secim = esle(ilanlar, kayitlar || []);
    return ilanlar.map((a, i) => {
      const r = secim.get(i);
      if (!r) return a;
      const b = { ...a }, alanlar = [];
      if (!Number.isInteger(b.kontenjan) && Number.isInteger(r.kontenjan)) { b.kontenjan = r.kontenjan; alanlar.push('kontenjan'); }
      if (!b.il && r.il && !/[,/]|\bve\b|türkiye|geneli|taşra/i.test(r.il) && r.il.length < 20) { b.il = r.il; alanlar.push('il'); }
      if (!b.sonBasvuru && r.sonBasvuru) { b.sonBasvuru = r.sonBasvuru; alanlar.push('son başvuru'); }
      if (!(b.ogrenim && b.ogrenim.length) && !(b.ogrenimMetin && b.ogrenimMetin.length) && r.ogrenim && r.ogrenim.length) { b.ogrenimMetin = r.ogrenim; b.ogrenimAciklama = r.ogrenimMetin; alanlar.push('öğrenim'); }
      if (!b.puanTuru && !(b.ptMetin && b.ptMetin.length)) {
        const pt = puanlar(r);
        if (pt.length) { b.ptMetin = pt; alanlar.push('KPSS puan türü'); }
      }
      if (r.kpssGerekmiyor && !b.kpssNotu) { b.kpssNotu = 'KPSS şartı yok'; alanlar.push('KPSS'); }
      if (!alanlar.length) return a;
      b.ekKaynak = { ad: (kaynak && kaynak.ad) || 'Kamu İlan Takvimi', url: r.url, alanlar };
      return b;
    });
  }
  // Takvim'de olup listemizde karşılığı olmayan, KPSS puanıyla alım yapan açık ilanlar yeni ilan olarak eklenir.
  // Eklenmeyenler: puan türü olmayan kayıtlar (öğretim üyesi/elemanı, şirket, askerî alım, engelli kontenjanı vb.)
  // ve listede aynı kurumun, aynı kontenjanlı veya aynı kadro sözcüklü ilanı bulunan kayıtlar (mükerrer olmasın).
  function ayniKurumGevsek(a, r) {
    const x = sadelestir(a.kurum), y = sadelestir(r.kurum);
    if (x.length < 5 || y.length < 5) return false;
    return x === y || x.includes(y) || y.includes(x);
  }
  function yeniler(ilanlar, kayitlar, kaynak, bugun) {
    const kullanilan = new Set(esle(ilanlar, kayitlar || []).values());
    const ad = (kaynak && kaynak.ad) || 'Kamu İlan Takvimi';
    const out = [];
    (kayitlar || []).forEach((r) => {
      if (!r || !r.url || !r.baslik || !r.kurum || kullanilan.has(r)) return;
      if (!r.sonBasvuru || (bugun && r.sonBasvuru < bugun)) return;
      const pt = puanlar(r);
      if (!pt.length || r.kpssGerekmiyor) return;
      if (/öğretim\s+(üyesi|elemanı|görevlisi)|engelli|eski hükümlü/i.test(r.baslik)) return;
      const benzer = ilanlar.filter((a) => ayniKurumGevsek(a, r));
      if (benzer.some((a) => !Number.isInteger(r.kontenjan) || a.kontenjan === r.kontenjan || baslikOrtak(a, r) > 0)) return;
      if (out.some((o) => o.url === r.url)) return;
      out.push({
        id: 'takvim-' + r.url.split('/').filter(Boolean).pop(), kaynak: 'takvim', url: r.url,
        baslik: r.baslik, kurum: r.kurum, kadro: '', il: r.il && !/[,/]|\bve\b|türkiye|geneli|taşra|belirtilen/i.test(r.il) ? r.il : null,
        kontenjan: Number.isInteger(r.kontenjan) ? r.kontenjan : null,
        ogrenim: r.ogrenim && r.ogrenim.length ? r.ogrenim : null, ogrenimAciklama: r.ogrenimMetin || null,
        ptMetin: pt, kpssNotu: null,
        sonBasvuru: r.sonBasvuru, ekKaynak: { ad, url: r.url, alanlar: ['ilanın tamamı'] },
      });
    });
    return out;
  }
  return { esle, uygula, yeniler, kurumEsles, sadelestir };
});
