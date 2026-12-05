// Tarayıcı tarafında ilan metninden şart çıkarma. Yalnızca metinde açıkça yazanı okur, tahmin etmez.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.KPSSParse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var tr = function (s) { return String(s == null ? '' : s).toLocaleLowerCase('tr'); };

  // İlan metni BBCode/HTML karışık gelebilir. Düz metne çevirir (HTML olarak yorumlanmaz, yalnızca textContent kullanılır).
  function bbMetin(s) {
    var t = String(s == null ? '' : s)
      .replace(/\[\*\]/g, '\n• ')
      .replace(/\[(?:br|\/p|\/li|\/h\d|\/div|\/tr)\]|<br\s*\/?>|<\/(?:p|li|div|tr|h\d)>/gi, '\n')
      .replace(/\[\/?[a-z0-9]+(?:=[^\]]*)?\]/gi, '')
      .replace(/<[^>]+>/g, '');
    if (typeof document !== 'undefined') { var ta = document.createElement('textarea'); ta.innerHTML = t; t = ta.value; }
    return t.replace(/[ \t ]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
  }

  function seviyeler(text) {
    var t = tr(text).replace(/ön\s?lisans/g, ' ÖNLISANS ');
    var out = [];
    if (/ortaöğretim|\blise\b|ilköğretim/.test(t)) out.push('orta');
    if (/ÖNLISANS/.test(t)) out.push('onlisans');
    if (/lisans(?!üstü)/.test(t.replace(/ÖNLISANS/g, ' '))) out.push('lisans');
    return out;
  }

  function puanTurleri(text) {
    var out = [], re = /\bKPSS\s*[-(]?\s*P\s?(\d{1,3})\b|\bP\s?(\d{1,3})\s*puan/gi, m;
    while ((m = re.exec(String(text || '')))) { var p = 'P' + (m[1] || m[2]); if (out.indexOf(p) < 0) out.push(p); }
    return out;
  }

  // Metinde geçen taban puanların en küçüğü. Farklı unvanların farklı tabanı olabilir; en küçüğü alınır.
  function enDusukTaban(text) {
    var re = /(?:taban\s*puan|en\s*az|asgari|minimum)\D{0,25}?\b([4-9]\d(?:[.,]\d{1,5})?)\b/gi, m, min = null;
    while ((m = re.exec(String(text || '')))) {
      var n = parseFloat(m[1].replace(',', '.'));
      if (n >= 40 && n <= 100 && (min === null || n < min)) min = n;
    }
    return min;
  }

  var gun = function (v) { var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : null; };

  return { bbMetin: bbMetin, seviyeler: seviyeler, puanTurleri: puanTurleri, enDusukTaban: enDusukTaban, gun: gun };
});
