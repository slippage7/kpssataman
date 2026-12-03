(function () {
  'use strict';

  var SOURCES = [
    { id: 'kamuilan', ad: 'Kamu İlan Sitesi', kurum: 'Strateji ve Bütçe Başkanlığı', url: 'https://kamuilan.sbb.gov.tr/', not: 'KPSS ile yapılan kamu personel alımı ilanları.' },
    { id: 'kariyerkapisi', ad: 'Kariyer Kapısı İşe Alım', kurum: 'Cumhurbaşkanlığı İK Ofisi', url: 'https://kariyerkapisi.gov.tr/isealim', not: 'Kurumların işe alım ilanları ve başvuruları.' },
    { id: 'iskur', ad: 'İŞKUR Açık İş İlanları', kurum: 'İŞKUR', url: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx', not: 'Kamu işçisi dahil açık işler. KPSS şartı olduğu doğrulanmadıkça KPSS ilanı sayılmaz.' },
    { id: 'osym', ad: 'ÖSYM', kurum: 'ÖSYM Başkanlığı', url: 'https://www.osym.gov.tr/SinavGrubu/Menu/338', not: 'KPSS merkezi yerleştirme tercih kılavuzları ve sonuçları. Doğrudan kurum alımlarından ayrı değerlendirilir.' },
    { id: 'resmigazete', ad: 'Resmi Gazete İlanlar', kurum: 'Resmi Gazete', url: 'https://www.resmigazete.gov.tr/ilanlar', not: 'Kurumların Resmi Gazete\'de yayımladığı ilanlar.' }
  ];
  var LEVELS = { lisans: 'Lisans', onlisans: 'Önlisans', orta: 'Ortaöğretim' };
  var KEY = 'kpssataman-v1';

  var state = { level: 'lisans', pt: 'P3', score: '', ilanlar: [], kaynaklar: [], loaded: false };
  var $ = function (id) { return document.getElementById(id); };

  function save() { try { localStorage.setItem(KEY, JSON.stringify({ level: state.level, pt: state.pt, score: state.score })); } catch (e) {} }
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d) { state.level = d.level || state.level; state.pt = d.pt || state.pt; state.score = d.score || ''; }
    } catch (e) {}
  }
  function num(v) { var n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
  function fmt(n) { return n.toFixed(3).replace('.', ','); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function srcName(id) { for (var i = 0; i < SOURCES.length; i++) if (SOURCES[i].id === id) return SOURCES[i].ad; return id || 'Kaynak'; }

  function daysLeft(iso) {
    if (!iso) return null;
    var t = new Date(iso + 'T23:59:59');
    if (isNaN(t)) return null;
    return Math.ceil((t - new Date()) / 86400000);
  }
  function isActive(i) { var d = daysLeft(i.sonBasvuru); return d !== null && d >= 0; }
  function sortByDeadline(a, b) {
    var da = daysLeft(a.sonBasvuru), db = daysLeft(b.sonBasvuru);
    if (da === null) return 1; if (db === null) return -1; return da - db;
  }

  function card(i, score) {
    var c = el('article', 'card');
    c.appendChild(el('h3', null, i.baslik || 'İlan'));
    var meta = el('div', 'meta');
    if (i.kurum) meta.appendChild(el('span', null, i.kurum));
    if (i.yayinTarihi && !isNaN(new Date(i.yayinTarihi).getTime())) meta.appendChild(el('span', null, 'Yayın: ' + new Date(i.yayinTarihi).toLocaleDateString('tr-TR')));
    if (i.il) meta.appendChild(el('span', null, i.il));
    if (i.kadro) meta.appendChild(el('span', null, i.kadro + ' kadro'));
    c.appendChild(meta);
    var b = el('div', 'badges');
    b.appendChild(el('span', 'badge', srcName(i.kaynak)));
    if (i.ogrenim && LEVELS[i.ogrenim]) b.appendChild(el('span', 'badge', LEVELS[i.ogrenim]));
    if (i.puanTuru) b.appendChild(el('span', 'badge', i.puanTuru));
    if (typeof i.tabanPuan === 'number') {
      var ok = score !== null && score >= i.tabanPuan;
      b.appendChild(el('span', 'badge' + (score === null ? '' : ok ? ' ok' : ' warn'), 'Taban ' + fmt(i.tabanPuan)));
    } else {
      b.appendChild(el('span', 'badge warn', 'Taban puan ilan metninde'));
    }
    var d = daysLeft(i.sonBasvuru);
    if (d !== null) b.appendChild(el('span', 'badge' + (d <= 3 ? ' warn' : ''), d === 0 ? 'Son gün bugün' : 'Son başvuru: ' + d + ' gün kaldı'));
    else b.appendChild(el('span', 'badge warn', 'Başvuru tarihi doğrulanmadı · aktif sayılmaz'));
    c.appendChild(b);
    var a = el('a', 'go', 'İlana git');
    a.href = i.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    c.appendChild(a);
    return c;
  }

  function sourceFallback(container, text) {
    container.appendChild(el('div', 'empty', text));
    SOURCES.forEach(function (s) {
      var c = el('article', 'card');
      c.appendChild(el('h3', null, s.ad));
      c.appendChild(el('p', 'hint', s.not));
      var a = el('a', 'go', 'Siteye git'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      c.appendChild(a); container.appendChild(c);
    });
  }

  function renderUygun() {
    var box = $('list-uygun'); box.textContent = '';
    var score = num(state.score);
    if (score === null) { box.appendChild(el('div', 'empty', 'Puanını yaz, sana uygun ilanlar burada listelensin.')); return; }
    if (!state.ilanlar.length) { sourceFallback(box, 'İlan listesi şu an boş. Puanını kontrol etmek için doğrudan kaynak sitelere gidebilirsin.'); return; }
    var rows = state.ilanlar.filter(function (i) {
      if (!isActive(i)) return false;
      // Eğitim ve puan türü açıkça eşleşmiyorsa ilanı 'uygun' diye göstermeyiz.
      if (i.ogrenim !== state.level || i.puanTuru !== state.pt) return false;
      if (typeof i.tabanPuan === 'number' && score < i.tabanPuan) return false;
      return true;
    }).sort(sortByDeadline);
    if (!rows.length) { box.appendChild(el('div', 'empty', 'Kaydı bulunan ilanlarda öğrenim ve puan türü açıkça eşleşen bir sonuç yok. Şartları belirsiz ilanları kaçırmamak için "Tüm ilanlar" ve resmî kaynakları da kontrol et.')); return; }
    box.appendChild(el('p', 'hint', rows.length + ' ilan bulundu, son başvurusu yakın olanlar üstte.'));
    rows.forEach(function (i) { box.appendChild(card(i, score)); });
  }

  function renderTum() {
    var box = $('list-tum'); box.textContent = '';
    var q = $('q').value.trim().toLocaleLowerCase('tr');
    var lv = $('f-level').value, sr = $('f-src').value;
    var score = num(state.score);
    var rows = state.ilanlar.filter(function (i) {
      if (!isActive(i)) return false;
      if (lv && i.ogrenim !== lv) return false;
      if (sr && i.kaynak !== sr) return false;
      if (q) {
        var hay = [i.baslik, i.kurum, i.il, i.kadro].join(' ').toLocaleLowerCase('tr');
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(sortByDeadline);
    if (!state.ilanlar.length) { sourceFallback(box, 'İlan listesi şu an boş. Kaynak siteleri doğrudan açabilirsin.'); return; }
    if (!rows.length) { box.appendChild(el('div', 'empty', 'Aramana uyan ilan yok.')); return; }
    box.appendChild(el('p', 'hint', rows.length + ' güncel ilan'));
    rows.forEach(function (i) { box.appendChild(card(i, score)); });
  }

  function renderFilteredList(containerId, predicate, emptyText) {
    var box = $(containerId); box.textContent = '';
    var rows = state.ilanlar.filter(predicate).sort(sortByDeadline);
    if (!rows.length) { box.appendChild(el('div', 'empty', emptyText)); return; }
    box.appendChild(el('p', 'hint', rows.length + ' kayıt bulundu. Başvuru şartları için resmî ilan metnini aç.'));
    rows.forEach(function (i) { box.appendChild(card(i, null)); });
  }

  function renderMerkezi() {
    renderFilteredList('list-merkezi', function (i) {
      var date = i.yayinTarihi ? new Date(i.yayinTarihi).getTime() : 0;
      return (i.kaynak === 'osym' || /merkezi (yerleştirme|atama)|tercih kılavuzu/i.test(i.baslik || '')) && date >= Date.now() - 90 * 86400000;
    }, 'Şu an listelenebilen doğrulanmış ÖSYM kaydı yok. Merkezi yerleştirme duyuruları için ÖSYM kaynağını kontrol et.');
  }

  function renderIskur() {
    renderFilteredList('list-iskur', function (i) { return i.kaynak === 'iskur'; },
      'Şu an listelenebilen İŞKUR kaydı yok. Açık iş ilanları İŞKUR sitesinde ayrıca yayımlanır.');
  }

  function renderKaynak() {
    var box = $('list-kaynak'); box.textContent = '';
    SOURCES.forEach(function (s) {
      var c = el('article', 'card');
      c.appendChild(el('h3', null, s.ad));
      c.appendChild(el('p', 'hint', s.kurum + ' · ' + s.not));
      var status = state.kaynaklar.find(function (x) { return x.id === s.id; });
      if (status) c.appendChild(el('p', 'badge ' + (status.durum === 'ok' ? 'ok' : 'warn'), status.mesaj));
      var a = el('a', 'go', 'Siteye git'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      c.appendChild(a); box.appendChild(c);
    });
  }

  function paintTypes() {
    document.querySelectorAll('#types button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.level === state.level ? 'true' : 'false'); });
    $('score-label').textContent = 'KPSS puanım (' + state.pt + ')';
  }

  function showTab(name) {
    document.querySelectorAll('#tabs button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tab === name ? 'true' : 'false'); });
    ['uygun', 'tum', 'merkezi', 'iskur', 'kaynak'].forEach(function (t) { $('tab-' + t).hidden = t !== name; });
    try { history.replaceState(null, '', '#' + name); } catch (e) {}
  }

  function init() {
    load();
    $('score').value = state.score;
    paintTypes();
    SOURCES.forEach(function (s) { var o = el('option', null, s.ad); o.value = s.id; $('f-src').appendChild(o); });
    document.querySelectorAll('#types button').forEach(function (b) {
      b.addEventListener('click', function () { state.level = b.dataset.level; state.pt = b.dataset.pt; paintTypes(); save(); renderUygun(); });
    });
    $('score').addEventListener('input', function () { state.score = this.value; save(); renderUygun(); renderTum(); });
    ['q', 'f-level', 'f-src'].forEach(function (id) { $(id).addEventListener('input', renderTum); });
    document.querySelectorAll('#tabs button').forEach(function (b) { b.addEventListener('click', function () { showTab(b.dataset.tab); }); });
    renderKaynak(); renderUygun(); renderTum(); renderMerkezi(); renderIskur();
    var h = (location.hash || '').replace('#', '');
    if (['uygun', 'tum', 'merkezi', 'iskur', 'kaynak'].indexOf(h) > -1) showTab(h);

    fetch('data/ilanlar.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        state.ilanlar = Array.isArray(d.ilanlar) ? d.ilanlar : [];
        state.kaynaklar = Array.isArray(d.kaynaklar) ? d.kaynaklar : [];
        if (d.guncelleme) {
          var t = new Date(d.guncelleme);
          if (!isNaN(t)) $('updated').textContent = 'Son güncelleme: ' + t.toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' });
        }
        renderKaynak(); renderUygun(); renderTum(); renderMerkezi(); renderIskur(); renderMerkezi(); renderIskur();
      })
      .catch(function () {
        $('status').textContent = 'İlan listesi yüklenemedi. Kaynak sitelere doğrudan ulaşabilirsin.';
        renderUygun(); renderTum();
      });
  }
  init();
})();
