(function () {
  'use strict';

  var SOURCES = [
    { id: 'kamuilan', ad: 'Kamu ilanları (SBB)', kurum: 'Strateji ve Bütçe Başkanlığı', url: 'https://kamuilan.sbb.gov.tr/', not: 'Kamu kurumlarının personel alım duyuruları.' },
    { id: 'kariyerkapisi', ad: 'Kariyer Kapısı işe alım', kurum: 'Cumhurbaşkanlığı İnsan Kaynakları Ofisi', url: 'https://kariyerkapisi.gov.tr/isealim', not: 'Kurumların personel alım ilanları ve başvuru süreçleri.' },
    { id: 'iskur', ad: 'İŞKUR açık iş ilanları', kurum: 'İŞKUR', url: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx', not: 'Kamu işçisi alımları dâhil olmak üzere yayımlanan açık iş ilanları.' },
    { id: 'osym', ad: 'ÖSYM', kurum: 'ÖSYM Başkanlığı', url: 'https://www.osym.gov.tr/SinavGrubu/Menu/338', not: 'KPSS merkezî yerleştirme tercih kılavuzları ve sonuçları. Bu duyurular, kurumların doğrudan personel alımlarından ayrı değerlendirilir.' },
    { id: 'resmigazete', ad: 'Resmî Gazete ilanları', kurum: 'Resmî Gazete', url: 'https://www.resmigazete.gov.tr/ilanlar', not: 'Kurumların Resmî Gazete\'de yayımladığı ilanlar.' }
  ];
  var LEVELS = { lisans: 'Lisans', onlisans: 'Ön lisans', orta: 'Ortaöğretim' };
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
    if (i.yayinTarihi && !isNaN(new Date(i.yayinTarihi).getTime())) meta.appendChild(el('span', null, 'Yayımlanma tarihi: ' + new Date(i.yayinTarihi).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })));
    if (i.il) meta.appendChild(el('span', null, i.il));
    if (i.kadro) meta.appendChild(el('span', null, 'Kadro: ' + i.kadro));
    c.appendChild(meta);
    var b = el('div', 'badges');
    b.appendChild(el('span', 'badge', srcName(i.kaynak)));
    if (i.ogrenim && LEVELS[i.ogrenim]) b.appendChild(el('span', 'badge', LEVELS[i.ogrenim]));
    if (i.puanTuru) b.appendChild(el('span', 'badge', i.puanTuru));
    if (typeof i.tabanPuan === 'number') {
      var ok = score !== null && score >= i.tabanPuan;
      b.appendChild(el('span', 'badge' + (score === null ? '' : ok ? ' ok' : ' warn'), 'Taban puan: ' + fmt(i.tabanPuan)));
    } else {
      b.appendChild(el('span', 'badge warn', 'Taban puan bilgisi bulunmuyor'));
    }
    var d = daysLeft(i.sonBasvuru);
    if (d !== null) b.appendChild(el('span', 'badge' + (d <= 3 ? ' warn' : ''), d === 0 ? 'Son başvuru tarihi bugün' : 'Son başvuru tarihine ' + d + ' gün kaldı'));
    else b.appendChild(el('span', 'badge warn', 'Son başvuru tarihi doğrulanmadı. Bu ilan aktif ilan olarak değerlendirilmez.'));
    c.appendChild(b);
    var a = el('a', 'go', 'İlana git');
    a.href = i.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    c.appendChild(a);
    return c;
  }

  function sourceFallback(container, text) {
    var empty = el('div', 'empty');
    empty.appendChild(el('p', null, text));
    var button = el('button', 'empty-action', 'Resmî kaynakları görüntüle');
    button.type = 'button';
    button.addEventListener('click', function () { showTab('kaynak'); });
    empty.appendChild(button);
    container.appendChild(empty);
  }

  function renderUygun() {
    var box = $('list-uygun'); box.textContent = '';
    var score = num(state.score);
    if (score === null) { box.appendChild(el('div', 'empty', 'KPSS puanınızı girin. Başvuru koşulları doğrulanmış ve puanınıza uygun ilanlar burada listelenir.')); return; }
    if (!state.ilanlar.length) { sourceFallback(box, 'Şu anda listelenebilen ilan bulunmuyor. Güncel duyurular için resmî kaynakları ziyaret edebilirsiniz.'); return; }
    var rows = state.ilanlar.filter(function (i) {
      if (!isActive(i)) return false;
      // Eğitim ve puan türü açıkça eşleşmiyorsa ilanı 'uygun' diye göstermeyiz.
      if (i.ogrenim !== state.level || i.puanTuru !== state.pt) return false;
      if (typeof i.tabanPuan === 'number' && score < i.tabanPuan) return false;
      return true;
    }).sort(sortByDeadline);
    if (!rows.length) { box.appendChild(el('div', 'empty', 'Kayıtlı ilanlar arasında öğrenim düzeyi ve puan türü eşleşen bir sonuç bulunamadı. Diğer duyurular için “Tüm ilanlar” bölümünü ve resmî kaynakları inceleyebilirsiniz.')); return; }
    box.appendChild(el('p', 'hint', rows.length + ' uygun ilan bulundu. Son başvuru tarihi yaklaşan ilanlar listenin üst kısmında gösterilir.'));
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
    if (!state.ilanlar.length) { sourceFallback(box, 'Şu anda listelenebilen ilan bulunmuyor. Güncel duyurular için resmî kaynakları ziyaret edebilirsiniz.'); return; }
    if (!rows.length) { box.appendChild(el('div', 'empty', 'Aramanızla eşleşen ilan bulunamadı.')); return; }
    box.appendChild(el('p', 'hint', rows.length + ' aktif ilan listeleniyor.'));
    rows.forEach(function (i) { box.appendChild(card(i, score)); });
  }

  function renderFilteredList(containerId, predicate, emptyText) {
    var box = $(containerId); box.textContent = '';
    var rows = state.ilanlar.filter(predicate).sort(sortByDeadline);
    if (!rows.length) { box.appendChild(el('div', 'empty', emptyText)); return; }
    box.appendChild(el('p', 'hint', rows.length + ' kayıt bulundu. Başvuru koşullarını ilgili kurumun resmî duyurusundan inceleyin.'));
    rows.forEach(function (i) { box.appendChild(card(i, null)); });
  }

  function renderMerkezi() {
    renderFilteredList('list-merkezi', function (i) {
      var date = i.yayinTarihi ? new Date(i.yayinTarihi).getTime() : 0;
      return (i.kaynak === 'osym' || /merkez[iî] (yerleştirme|atama)|tercih kılavuzu/i.test(i.baslik || '')) && date >= Date.now() - 90 * 86400000;
    }, 'Şu anda listelenebilen doğrulanmış ÖSYM kaydı bulunmuyor. Güncel duyurular için ÖSYM’nin resmî internet sitesini ziyaret edebilirsiniz.');
  }

  function renderIskur() {
    renderFilteredList('list-iskur', function (i) { return i.kaynak === 'iskur'; },
      'Şu anda listelenebilen İŞKUR kaydı bulunmuyor. Açık iş ilanlarını İŞKUR’un resmî internet sitesinden inceleyebilirsiniz.');
  }

  function sourceStatusText(status) {
    var message = String(status && status.mesaj || '');
    if (/403/.test(message)) return 'Kaynağa erişim engellendi (HTTP 403).';
    if (/timeout|timed out|aborted/i.test(message)) return 'Zaman aşımı nedeniyle kaynağa erişilemedi.';
    if (/ilan servisine erişilemiyor/i.test(message)) return 'Siteye erişildi ancak ilan servisine ulaşılamadı.';
    if (/ilan listesi okunamadı/i.test(message)) return 'Siteye erişildi ancak ilan listesi okunamadı.';
    return message || 'Kaynağın tarama durumu henüz bildirilmedi.';
  }

  function renderKaynak() {
    var box = $('list-kaynak'); box.textContent = '';
    SOURCES.forEach(function (s) {
      var c = el('article', 'card');
      c.classList.add('source-card');
      c.appendChild(el('h3', null, s.ad));
      c.appendChild(el('p', 'meta source-meta', s.kurum));
      c.appendChild(el('p', 'hint source-description', s.not));
      var status = state.kaynaklar.find(function (x) { return x.id === s.id; });
      if (status) {
        c.appendChild(el('span', 'source-status-label', 'Son tarama durumu'));
        c.appendChild(el('p', 'badge source-status ' + (status.durum === 'ok' ? 'ok' : 'warn'), sourceStatusText(status)));
      }
      var a = el('a', 'go', 'Kaynağı aç'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      c.appendChild(a); box.appendChild(c);
    });
  }

  function setTheme(theme, persist) {
    var isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    var toggle = $('theme-toggle');
    if (toggle) {
      toggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      toggle.setAttribute('aria-label', isDark ? 'Açık temaya geç' : 'Koyu temaya geç');
      var icon = toggle.querySelector('.theme-icon');
      var label = toggle.querySelector('.theme-label');
      if (icon) icon.textContent = isDark ? '☀' : '☾';
      if (label) label.textContent = isDark ? 'Açık tema' : 'Koyu tema';
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#0B1220' : '#1E3A8A');
    if (persist) {
      try { localStorage.setItem('kpssataman-theme', isDark ? 'dark' : 'light'); } catch (e) {}
    }
  }

  function initTheme() {
    var preferred = 'light';
    try {
      preferred = localStorage.getItem('kpssataman-theme') === 'dark' ? 'dark' : 'light';
    } catch (e) {}
    setTheme(preferred, false);
    $('theme-toggle').addEventListener('click', function () {
      var current = document.documentElement.getAttribute('data-theme');
      setTheme(current === 'dark' ? 'light' : 'dark', true);
    });
  }

  function paintTypes() {
    document.querySelectorAll('#types button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.level === state.level ? 'true' : 'false'); });
    $('score-label').textContent = 'KPSS puanınız (' + state.pt + ')';
    $('results-point').textContent = state.pt;
  }

  function showTab(name) {
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tab === name ? 'true' : 'false'); });
    ['uygun', 'tum', 'merkezi', 'iskur', 'kaynak'].forEach(function (t) { $('tab-' + t).hidden = t !== name; });
    try { history.replaceState(null, '', '#' + name); } catch (e) {}
  }

  function init() {
    load();
    initTheme();
    $('score').value = state.score;
    paintTypes();
    SOURCES.forEach(function (s) { var o = el('option', null, s.ad); o.value = s.id; $('f-src').appendChild(o); });
    document.querySelectorAll('#types button').forEach(function (b) {
      b.addEventListener('click', function () { state.level = b.dataset.level; state.pt = b.dataset.pt; paintTypes(); save(); renderUygun(); });
    });
    $('score').addEventListener('input', function () { state.score = this.value; save(); renderUygun(); renderTum(); });
    ['q', 'f-level', 'f-src'].forEach(function (id) { $(id).addEventListener('input', renderTum); });
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { showTab(b.dataset.tab); }); });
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
          if (!isNaN(t)) {
            var dateText = t.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
            var timeText = String(t.getHours()).padStart(2, '0') + '.' + String(t.getMinutes()).padStart(2, '0');
            $('updated').textContent = 'Son güncelleme: ' + dateText + ', ' + timeText;
          }
        }
        renderKaynak(); renderUygun(); renderTum(); renderMerkezi(); renderIskur();
      })
      .catch(function () {
        $('status').textContent = 'İlan listesi yüklenemedi. Güncel duyurular için ilgili kurumların resmî internet sitelerini ziyaret edebilirsiniz.';
        renderUygun(); renderTum();
      });
  }
  init();
})();
