/* KPSS Ataman: ilan eşleştirme motoru. Tarayıcıda ve Node'da çalışır. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KPSSMatch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LEVELS = { orta: 'Ortaöğretim', onlisans: 'Önlisans', lisans: 'Lisans' };
  var DEFAULT_PT = { orta: 'P94', onlisans: 'P93', lisans: 'P3' };

  function norm(s) {
    return String(s == null ? '' : s).toLocaleLowerCase('tr').replace(/[^a-z0-9çğıöşü\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function tokens(s) { return norm(s).split(' ').filter(function (w) { return w.length > 2; }); }

  // Bugünün tarihi (İstanbul). Her ilan için defalarca çağrıldığından biçimlendirici ve sonuç kısa süre önbelleğe alınır (telefonda yük sayfa yüklenişini 0,8 sn uzatıyordu).
  var gunBicim = null, gunSon = 0, gunDeger = '';
  function today() {
    var t = Date.now();
    if (gunDeger && t - gunSon < 30000) return gunDeger;
    if (!gunBicim) gunBicim = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' });
    gunDeger = gunBicim.format(new Date(t)); gunSon = t;
    return gunDeger;
  }
  function dayDiff(a, b) {
    var x = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
    var y = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
    return Math.round((y - x) / 86400000);
  }
  function isActive(ilan, bugun) {
    bugun = bugun || today();
    return !ilan.sonBasvuru || ilan.sonBasvuru >= bugun;
  }
  function daysLeft(ilan, bugun) {
    if (!ilan.sonBasvuru) return null;
    return dayDiff(bugun || today(), ilan.sonBasvuru);
  }

  function departmentMatches(mine, list) {
    var a = norm(mine);
    if (!a) return false;
    var at = tokens(mine);
    return list.some(function (item) {
      var b = norm(item);
      if (!b) return false;
      if (a === b || a.indexOf(b) > -1 || b.indexOf(a) > -1) return true;
      var bt = tokens(item);
      if (!at.length || !bt.length) return false;
      var small = at.length <= bt.length ? at : bt;
      var big = at.length <= bt.length ? bt : at;
      return small.every(function (w) { return big.indexOf(w) > -1; });
    });
  }

  function parseScore(v) {
    if (v == null || v === '') return null;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  /*
   * profil: { level: 'orta'|'onlisans'|'lisans', pt: 'P3', score: 78.5, bolum: '', kodlar: ['3010'] }
   * Dönüş: { durum: 'uygun'|'kontrol'|'uygunDegil', eksik: sayı, nedenler: [{t:'ok'|'eksik'|'ret', k, m}] }
   * Bir şart ilanda yoksa "uygun" denmez; 'kontrol' olarak işaretlenir ve neyin eksik olduğu yazılır.
   */
  function evaluate(ilan, p) {
    var out = [];
    var ret = false, eksik = 0;
    function add(t, k, m) {
      out.push({ t: t, k: k, m: m });
      if (t === 'ret') ret = true;
      if (t === 'eksik') eksik++;
    }
    var score = parseScore(p.score);
    var kodlar = (p.kodlar || []).map(function (k) { return String(k).trim(); }).filter(Boolean);

    if (Array.isArray(ilan.ogrenim) && ilan.ogrenim.length) {
      if (ilan.ogrenim.indexOf(p.level) > -1) add('ok', 'ogrenim', LEVELS[p.level] + ' mezunları başvurabilir.');
      else add('ret', 'ogrenim', 'İlan ' + ilan.ogrenim.map(function (l) { return LEVELS[l] || l; }).join(' / ') + ' mezunları için. Sen ' + LEVELS[p.level] + ' seçtin.');
    } else add('eksik', 'ogrenim', 'Aranan öğrenim düzeyi ilanda okunamadı.');

    var ptOk = false;
    if (ilan.puanTuru && p.pt) {
      if (String(ilan.puanTuru).toUpperCase() === String(p.pt).toUpperCase()) { ptOk = true; add('ok', 'pt', 'Puan türü uyuyor (' + ilan.puanTuru + ').'); }
      else add('ret', 'pt', 'İlan ' + ilan.puanTuru + ' puan türü arıyor. Sende ' + p.pt + ' var.');
    } else if (!ilan.puanTuru) add('eksik', 'pt', 'Aranan puan türü ilanda okunamadı.');
    else add('eksik', 'pt', 'Puan türü seçilmedi.');

    if (typeof ilan.tabanPuan === 'number') {
      if (score == null) add('eksik', 'puan', 'KPSS puanı girilmedi.');
      else if (score >= ilan.tabanPuan) add('ok', 'puan', 'Puanın taban puanı karşılıyor (' + score + ' ≥ ' + ilan.tabanPuan + ').');
      else add('ret', 'puan', 'Puanın taban puanın altında (' + score + ' < ' + ilan.tabanPuan + ').');
    } else add('eksik', 'puan', 'Taban puan ilanda okunamadı.');

    if (Array.isArray(ilan.bolumler) && ilan.bolumler.length) {
      if (!norm(p.bolum)) add('eksik', 'bolum', 'İlan belirli bölümleri arıyor. Bölümünü girersen kontrol ederiz.');
      else if (departmentMatches(p.bolum, ilan.bolumler)) add('ok', 'bolum', 'Bölümün ilandaki listede var.');
      else add('ret', 'bolum', 'Bölümün ilandaki listede görünmüyor. İlan metnini yine de kontrol et.');
    } else if (ilan.sartlarDogrulandi === true) add('ok', 'bolum', 'Bölüm şartı yok.');
    else add('eksik', 'bolum', 'Bölüm veya program şartı okunamadı. İlan metninden kontrol et.');

    if (Array.isArray(ilan.nitelikKodlari) && ilan.nitelikKodlari.length) {
      if (!kodlar.length) add('eksik', 'kod', 'İlan nitelik kodu arıyor (' + ilan.nitelikKodlari.join(', ') + '). Kodunu girersen kontrol ederiz.');
      else if (kodlar.some(function (k) { return ilan.nitelikKodlari.indexOf(k) > -1; })) add('ok', 'kod', 'Nitelik kodun ilanda var.');
      else add('ret', 'kod', 'Nitelik kodun ilandaki kodlarla eşleşmiyor (' + ilan.nitelikKodlari.join(', ') + ').');
    } else if (ilan.sartlarDogrulandi === true) add('ok', 'kod', 'Nitelik kodu şartı yok.');
    else add('eksik', 'kod', 'Nitelik kodu şartı okunamadı. İlan metninden kontrol et.');

    return { durum: ret ? 'uygunDegil' : eksik ? 'kontrol' : 'uygun', eksik: eksik, nedenler: out };
  }

  var SIRA = { uygun: 0, kontrol: 1, uygunDegil: 2 };
  function evaluateAll(ilanlar, p) {
    return ilanlar.map(function (i) { return { ilan: i, sonuc: evaluate(i, p) }; }).sort(function (a, b) {
      var d = SIRA[a.sonuc.durum] - SIRA[b.sonuc.durum];
      if (d) return d;
      if (a.sonuc.eksik !== b.sonuc.eksik) return a.sonuc.eksik - b.sonuc.eksik;
      var x = a.ilan.sonBasvuru || '9999-12-31', y = b.ilan.sonBasvuru || '9999-12-31';
      return x < y ? -1 : x > y ? 1 : 0;
    });
  }

  return { LEVELS: LEVELS, DEFAULT_PT: DEFAULT_PT, norm: norm, today: today, dayDiff: dayDiff, isActive: isActive, daysLeft: daysLeft, parseScore: parseScore, departmentMatches: departmentMatches, evaluate: evaluate, evaluateAll: evaluateAll };
});
