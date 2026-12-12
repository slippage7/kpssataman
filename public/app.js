(function () {
  'use strict';

  const M = window.KPSSMatch;
  const TABS = ['uygun', 'tum', 'merkezi', 'iskur', 'arsiv', 'kaynak'];
  const LEVELS = M.LEVELS;
  const KATEGORI = {
    memur: 'Memur',
    sozlesmeli: 'Sözleşmeli personel',
    isci: 'İşçi',
    universite: 'Üniversite',
    belediye: 'Belediye',
    bakanlik: 'Bakanlık',
    merkezi: 'Merkezî yerleştirme',
    diger: 'Diğer',
  };
  const KEY = 'kpssataman-v2';
  const STALE_SAAT = 36;

  const SOURCES = [
    { id: 'kamuilan', ad: 'SBB Kamu İlanları', kurum: 'Strateji ve Bütçe Başkanlığı', url: 'https://kamuilan.sbb.gov.tr/', not: 'Kamu kurumlarının personel alım duyuruları.' },
    { id: 'kariyerkapisi', ad: 'Kariyer Kapısı İşe Alım', kurum: 'Cumhurbaşkanlığı İnsan Kaynakları Ofisi', url: 'https://kariyerkapisi.gov.tr/isealim', not: 'Kamu kurumlarının personel alım ilanları ve başvuru süreçleri.' },
    { id: 'iskur', ad: 'İŞKUR Açık İş İlanları', kurum: 'Türkiye İş Kurumu', url: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx', not: 'Kamu işçisi alımları dâhil olmak üzere yayımlanan açık iş ilanları.' },
    { id: 'osym', ad: 'ÖSYM', kurum: 'Ölçme, Seçme ve Yerleştirme Merkezi Başkanlığı', url: 'https://www.osym.gov.tr/SinavGrubu/Menu/338', not: 'KPSS merkezî yerleştirme tercih kılavuzları ve sonuçları. Bu duyurular kurumların doğrudan personel alımlarından ayrı değerlendirilir.' },
    { id: 'resmigazete', ad: 'Resmî Gazete', kurum: 'Resmî Gazete', url: 'https://www.resmigazete.gov.tr/ilanlar', not: 'Kamu kurumlarının Resmî Gazete\'de yayımladığı resmî ilanlar.' },
  ];

  const kaynakAdi = (id) => {
    const s = SOURCES.find((x) => x.id === id);
    return s ? s.ad : id === 'manuel' ? 'Elle eklendi' : id || 'Kaynak';
  };

  const state = {
    level: 'lisans',
    pt: 'P3',
    score: '',
    bolum: '',
    kodlar: '',
    hepsi: false,
    ilanlar: [],
    arsiv: null,
    kaynaklar: [],
    meta: {},
    yuklendi: false,
  };

  const $ = (id) => document.getElementById(id);

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  const num = M.parseScore;
  const fmtPuan = (n) => n.toFixed(3).replace('.', ',');

  function fmtTarih(iso) {
    if (!iso) return null;
    const d = new Date(iso + 'T00:00:00Z');
    return isNaN(d) ? null : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  function fmtZaman(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    return isNaN(d) ? null : d.toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
  }

  const gunTR = (iso) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }) : null);
  const kalan = (i) => M.daysLeft(i);
  const aktifMi = (i) => i.sonBasvuru && i.sonBasvuru >= M.today();
  const resmiUrl = (i) => i.basvuruUrl || i.url;
  const kaynakDisi = (i) => i.kaynak === 'osym' || i.kaynak === 'iskur' || i.kategori === 'merkezi';
  const sonBasvuruSirasi = (a, b) => {
    const x = a.sonBasvuru || '9999';
    const y = b.sonBasvuru || '9999';
    return x < y ? -1 : x > y ? 1 : 0;
  };

  function basvuruDurumu(i, secenek) {
    if (secenek && secenek.arsiv) return { sinif: 'bad', etiket: 'Arşiv' };
    if (!i.sonBasvuru) return { sinif: 'warn', etiket: 'Son başvuru okunamadı' };
    const d = kalan(i);
    if (d === null) return { sinif: 'warn', etiket: 'Son başvuru okunamadı' };
    if (d < 0) return { sinif: 'bad', etiket: 'Süresi doldu' };
    if (d === 0) return { sinif: 'warn', etiket: 'Son gün bugün' };
    if (d <= 3) return { sinif: 'warn', etiket: d + ' gün kaldı' };
    return { sinif: 'ok', etiket: 'Başvuru açık' };
  }

  function scoreGecerli(raw) {
    const n = num(raw);
    if (n === null) return { ok: false, n: null, msg: null };
    if (n < 0 || n > 100) return { ok: false, n: null, msg: 'Puan 0 ile 100 arasında olmalıdır.' };
    return { ok: true, n: n, msg: null };
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        level: state.level,
        pt: state.pt,
        score: state.score,
        bolum: state.bolum,
        kodlar: state.kodlar,
      }));
    } catch (e) {}
  }

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d) {
        ['level', 'pt', 'score', 'bolum', 'kodlar'].forEach((k) => {
          if (typeof d[k] === 'string') state[k] = d[k];
        });
      }
    } catch (e) {}
  }

  function profil() {
    return {
      level: state.level,
      pt: state.pt,
      score: scoreGecerli(state.score).n,
      bolum: state.bolum,
      kodlar: state.kodlar.split(/[\s,;]+/).filter(Boolean),
    };
  }

  const DURUM = {
    uygun: { sinif: 'ok', etiket: 'Koşullar karşılanıyor' },
    kontrol: { sinif: 'warn', etiket: 'Koşulları kontrol edin' },
    uygunDegil: { sinif: 'bad', etiket: 'Koşullar karşılanmıyor' },
  };
  const NEDEN_ETIKET = { ok: 'Uygun', eksik: 'Kontrol edin', ret: 'Uygun değil' };

  function syncClearButtons() {
    const q = $('q');
    const qc = $('q-clear');
    if (q && qc) qc.hidden = !q.value;
    const qa = $('q-arsiv');
    const qac = $('q-arsiv-clear');
    if (qa && qac) qac.hidden = !qa.value;
  }

  function kart(i, sonuc, secenek) {
    secenek = secenek || {};
    const c = el('article', 'card reveal-card');
    if (sonuc) c.classList.add('card-' + DURUM[sonuc.durum].sinif);

    const head = el('div', 'card-head');
    head.appendChild(el('h3', null, i.baslik || 'İlan'));
    const bd = basvuruDurumu(i, secenek);
    head.appendChild(el('span', 'badge ' + bd.sinif + ' status-badge', bd.etiket));
    c.appendChild(head);

    const kurum = [i.kurum, i.birim].filter(Boolean).join(' · ');
    if (kurum) c.appendChild(el('p', 'card-org', kurum));

    const bas = fmtTarih(i.baslangicTarihi);
    const yay = fmtTarih(i.yayinTarihi);
    const son = fmtTarih(i.sonBasvuru);
    const d = kalan(i);
    const gerekli = !secenek.tarihsizGizle;
    const olgular = el('dl', 'facts');
    const olgu = (k, v, cls) => {
      const w = el('div', cls || null);
      w.appendChild(el('dt', null, k));
      const dd = el('dd', v ? null : 'na', v || 'Belirtilmemiş');
      w.appendChild(dd);
      olgular.appendChild(w);
    };

    if (i.il) olgu('İl', i.il);
    if (gerekli || i.kadro) olgu('Kadro', i.kadro || null);
    if (gerekli || Number.isInteger(i.kontenjan)) {
      olgu('Kontenjan', Number.isInteger(i.kontenjan) ? String(i.kontenjan) : null);
    }
    if (gerekli || (i.ogrenim && i.ogrenim.length)) {
      olgu('Öğrenim', i.ogrenim && i.ogrenim.length ? i.ogrenim.map((l) => LEVELS[l] || l).join(' / ') : null);
    }
    if (gerekli || i.puanTuru || typeof i.tabanPuan === 'number') {
      olgu(
        'Puan',
        [i.puanTuru, typeof i.tabanPuan === 'number' ? 'taban ' + fmtPuan(i.tabanPuan) : null].filter(Boolean).join(' · ') || null
      );
    }
    if (bas) olgu('Başvuru başlangıcı', bas);
    else if (yay) olgu('Yayım tarihi', yay);
    if (son) {
      olgu(
        'Son başvuru',
        son + (d === null ? '' : d < 0 ? ' (süresi doldu)' : d === 0 ? ' (son gün bugün)' : ' (' + d + ' gün kaldı)'),
        d !== null && d >= 0 && d <= 3 ? 'urgent' : null
      );
    } else if (gerekli) olgu('Son başvuru', null);
    c.appendChild(olgular);

    const b = el('div', 'badges');
    (i.kaynaklar && i.kaynaklar.length ? i.kaynaklar : [i.kaynak]).forEach((k) => {
      b.appendChild(el('span', 'badge', kaynakAdi(k)));
    });
    if (i.kategori && KATEGORI[i.kategori] && i.kategori !== 'diger') {
      b.appendChild(el('span', 'badge', KATEGORI[i.kategori]));
    }
    if (secenek.arsivNedeni) b.appendChild(el('span', 'badge warn', 'Arşiv nedeni: ' + secenek.arsivNedeni));
    if (sonuc) b.appendChild(el('span', 'badge ' + DURUM[sonuc.durum].sinif, DURUM[sonuc.durum].etiket));
    c.appendChild(b);

    if (sonuc) {
      const det = el('details', 'reasons');
      det.appendChild(el('summary', null, 'Eşleşme ayrıntısı'));
      const ul = el('ul');
      sonuc.nedenler.forEach((n) => {
        const li = el('li', 'reason-' + n.t);
        li.appendChild(el('b', null, NEDEN_ETIKET[n.t] + ': '));
        li.appendChild(document.createTextNode(n.m));
        ul.appendChild(li);
      });
      det.appendChild(ul);
      c.appendChild(det);
    }

    const alt = el('div', 'card-foot');
    const z = fmtZaman(i.sonKontrol);
    alt.appendChild(el('span', 'trace', 'Kaynak: ' + kaynakAdi(i.kaynak) + (z ? ' · Son kontrol: ' + z : '')));
    const a = el('a', 'go', null);
    a.href = resmiUrl(i);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.appendChild(document.createTextNode(secenek.arsiv ? 'Resmî sayfayı aç' : 'Resmî ilanı gör'));
    const ext = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ext.setAttribute('viewBox', '0 0 24 24');
    ext.setAttribute('width', '14');
    ext.setAttribute('height', '14');
    ext.setAttribute('aria-hidden', 'true');
    ext.setAttribute('class', 'icon-external');
    ext.innerHTML = '<path fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" d="M14 5h5v5M19 5l-9 9M10 5H5v14h14v-5"/>';
    a.appendChild(ext);
    alt.appendChild(a);
    c.appendChild(alt);
    return c;
  }

  function kaynakOzeti() {
    const hatali = state.kaynaklar.filter((k) => k.durum !== 'ok').length;
    if (!state.kaynaklar.length) return '';
    return hatali
      ? ' Şu anda ' + state.kaynaklar.length + ' kaynağın ' + hatali + ' tanesi tam okunamıyor. Ayrıntı için “Resmî kaynaklar” bölümüne bakın.'
      : '';
  }

  function bos(container, metin, buton) {
    const empty = el('div', 'empty');
    empty.appendChild(el('p', null, metin));
    if (buton !== false) {
      const button = el('button', 'empty-action', 'Resmî kaynakları görüntüle');
      button.type = 'button';
      button.addEventListener('click', () => showTab('kaynak'));
      empty.appendChild(button);
    }
    container.appendChild(empty);
  }

  const VERI_YOK = () =>
    'Sistemde şu anda doğrulanmış ve aktif bir ilan kaydı yok. Bu, kurumların ilan yayımlamadığı anlamına gelmez.' +
    kaynakOzeti() +
    ' Güncel duyurular için resmî kaynakları inceleyin.';

  function aktifIlanlar() {
    return state.ilanlar.filter((i) => !kaynakDisi(i) && aktifMi(i));
  }

  function setLoading(on) {
    const bar = $('loading-bar');
    if (bar) bar.hidden = !on;
    document.body.classList.toggle('is-loading', on);
  }

  function renderIstatistik() {
    const kutu = $('stats');
    if (!kutu) return;
    kutu.textContent = '';
    const aktif = aktifIlanlar();
    const bugun = M.today();
    const yeni = aktif.filter((i) => gunTR(i.ilkGorulme) === bugun).length;
    const yaklasan = aktif.filter((i) => {
      const d = kalan(i);
      return d !== null && d >= 0 && d <= 7;
    }).length;
    const calisan = state.kaynaklar.filter((k) => k.durum === 'ok').length;
    const ogeler = [
      ['Aktif ilan', String(aktif.length), 'Son başvuru tarihi doğrulanmış'],
      ['Bugün eklenen', String(yeni), 'İlk kez görülen ilan'],
      ['Süresi yaklaşan', String(yaklasan), '7 gün içinde bitiyor'],
      ['Çalışan kaynak', calisan + '/' + (state.kaynaklar.length || SOURCES.length), 'Son kontrolde okunabilen'],
    ];
    ogeler.forEach((o) => {
      const s = el('div', 'stat');
      if (!state.yuklendi) s.classList.add('loading');
      s.appendChild(el('span', 'stat-label', o[0]));
      s.appendChild(el('strong', 'stat-value', state.yuklendi ? o[1] : '–'));
      s.appendChild(el('small', null, o[2]));
      kutu.appendChild(s);
    });
  }

  function renderUygun() {
    const box = $('list-uygun');
    if (!box) return;
    box.textContent = '';
    const hint = $('score-hint');
    const scoreEl = $('score');
    const sg = scoreGecerli(state.score);
    if (state.score && !sg.ok && sg.msg) {
      if (hint) hint.textContent = sg.msg;
      if (scoreEl) scoreEl.classList.add('invalid');
    } else {
      if (hint) hint.textContent = '0–100 arasında bir puan girin. Virgül veya nokta kullanabilirsiniz.';
      if (scoreEl) scoreEl.classList.remove('invalid');
    }

    const p = profil();
    if (p.score === null) {
      bos(
        box,
        state.score
          ? 'Geçerli bir KPSS puanı girin (0–100). Öğrenim düzeyiniz ve puan türünüzle eşleşen ilanlar burada listelenir.'
          : 'KPSS puanınızı girin. Öğrenim düzeyiniz, puan türünüz, bölümünüz ve nitelik kodlarınızla karşılaştırılan ilanlar burada listelenir.',
        false
      );
      return;
    }

    const havuz = aktifIlanlar();
    if (!havuz.length) {
      bos(box, VERI_YOK());
      return;
    }

    const sonuclar = M.evaluateAll(havuz, p);
    const grup = { uygun: [], kontrol: [], uygunDegil: [] };
    sonuclar.forEach((r) => grup[r.sonuc.durum].push(r));
    box.appendChild(
      el(
        'p',
        'hint',
        grup.uygun.length +
          ' ilanda tüm koşullar karşılanıyor, ' +
          grup.kontrol.length +
          ' ilanda bazı koşullar kontrol edilmeli, ' +
          grup.uygunDegil.length +
          ' ilan koşullarınızı karşılamıyor.'
      )
    );

    const bolumler = [
      ['uygun', 'Koşullar karşılanıyor', 'Bu ilanlarda öğrenim, puan türü, puan, bölüm ve nitelik şartlarının tamamı okunabildi ve sizinle uyuşuyor.'],
      ['kontrol', 'Koşulları kontrol edin', 'Çelişen bir şart yok. Ancak bazı şartlar ilan listesinden okunamadı veya bilgi girmediniz. Resmî ilan metnini inceleyin.'],
    ];
    if (state.hepsi) {
      bolumler.push(['uygunDegil', 'Koşulları karşılamıyor', 'En az bir şart sizinle uyuşmuyor. Ayrıntıyı kartta görebilirsiniz.']);
    }

    bolumler.forEach((g) => {
      if (!grup[g[0]].length) return;
      const h = el('div', 'group-title');
      h.appendChild(el('h3', null, g[1] + ' (' + grup[g[0]].length + ')'));
      h.appendChild(el('p', null, g[2]));
      box.appendChild(h);
      grup[g[0]].forEach((r) => box.appendChild(kart(r.ilan, r.sonuc)));
    });

    if (!grup.uygun.length && !grup.kontrol.length) {
      box.appendChild(
        el(
          'div',
          'empty',
          'Bu profille eşleşen veya kontrol edilebilecek ilan bulunamadı. “Koşulları karşılamayanları da göster” seçeneğiyle nedenlerine bakabilirsiniz.'
        )
      );
    }
  }

  function renderTum() {
    const box = $('list-tum');
    if (!box) return;
    box.textContent = '';
    syncClearButtons();

    const q = M.norm(($('q') && $('q').value) || '');
    const lv = ($('f-level') && $('f-level').value) || '';
    const sr = ($('f-src') && $('f-src').value) || '';
    const pt = ($('f-pt') && $('f-pt').value) || '';
    const kt = ($('f-kat') && $('f-kat').value) || '';
    const il = ($('f-il') && $('f-il').value) || '';
    const yeniMi = !!($('f-yeni') && $('f-yeni').checked);
    const yakinMi = !!($('f-yakin') && $('f-yakin').checked);
    const pmin = num(($('f-pmin') && $('f-pmin').value) || '');
    const pmax = num(($('f-pmax') && $('f-pmax').value) || '');
    const bugun = M.today();
    const havuz = aktifIlanlar();

    if (!havuz.length) {
      bos(box, VERI_YOK());
      renderTarihsizNotu(box);
      return;
    }

    const rows = havuz
      .filter((i) => {
        if (lv && !(i.ogrenim || []).includes(lv)) return false;
        if (sr && i.kaynak !== sr && !(i.kaynaklar || []).includes(sr)) return false;
        if (pt && i.puanTuru !== pt) return false;
        if (kt && i.kategori !== kt) return false;
        if (il && i.il !== il) return false;
        if (yeniMi && !(i.ilkGorulme && (new Date(bugun) - new Date(gunTR(i.ilkGorulme))) / 86400000 <= 3)) return false;
        if (yakinMi) {
          const d = kalan(i);
          if (d === null || d > 7) return false;
        }
        if (pmin !== null && !(typeof i.tabanPuan === 'number' && i.tabanPuan >= pmin)) return false;
        if (pmax !== null && !(typeof i.tabanPuan === 'number' && i.tabanPuan <= pmax)) return false;
        if (q) {
          const haystack = M.norm([i.baslik, i.kurum, i.birim, i.il, i.kadro].filter(Boolean).join(' '));
          if (haystack.indexOf(q) === -1) return false;
        }
        return true;
      })
      .sort(sonBasvuruSirasi);

    if (!rows.length) {
      box.appendChild(el('div', 'empty', q
        ? '“' + (($('q') && $('q').value) || '').trim() + '” aramasıyla eşleşen ilan bulunamadı. Farklı bir kelime deneyin veya filtreleri temizleyin.'
        : 'Ölçütlerinizle eşleşen ilan bulunamadı. Filtreleri gevşetmeyi deneyin.'));
      renderTarihsizNotu(box);
      return;
    }

    box.appendChild(el('p', 'hint', rows.length + ' aktif ilan listeleniyor. Son başvuru tarihi yakın olanlar önce gelir.'));
    rows.forEach((i) => box.appendChild(kart(i, null)));
    renderTarihsizNotu(box);
  }

  function renderTarihsizNotu(box) {
    const n = state.ilanlar.filter((i) => !kaynakDisi(i) && !i.sonBasvuru).length;
    if (n) box.appendChild(el('p', 'hint', n + ' kayıt son başvuru tarihi okunamadığı için aktif listeye alınmadı.'));
  }

  function renderListe(id, tahmin, bosMetin, secenek) {
    const box = $(id);
    if (!box) return;
    box.textContent = '';
    const rows = state.ilanlar
      .filter(tahmin)
      .sort((a, b) => ((b.yayinTarihi || b.ilkGorulme || '') < (a.yayinTarihi || a.ilkGorulme || '') ? -1 : 1));
    if (!rows.length) {
      bos(box, bosMetin + kaynakOzeti());
      return;
    }
    box.appendChild(el('p', 'hint', rows.length + ' kayıt bulundu. Başvuru koşullarını ilgili kurumun resmî duyurusundan doğrulayın.'));
    rows.forEach((i) => box.appendChild(kart(i, null, secenek)));
  }

  const renderMerkezi = () =>
    renderListe(
      'list-merkezi',
      (i) => i.kaynak === 'osym' || i.kategori === 'merkezi',
      'Son 90 gün içinde yayımlanmış bir ÖSYM merkezî yerleştirme kaydı bulunamadı. Güncel bilgi için ÖSYM’nin resmî duyurularını inceleyin.',
      { tarihsizGizle: true }
    );

  const renderIskur = () =>
    renderListe(
      'list-iskur',
      (i) => i.kaynak === 'iskur',
      'Şu anda listelenebilen bir İŞKUR ilanı yok. Güncel açık iş ilanları için İŞKUR’un resmî internet sitesini ziyaret edin.'
    );

  function renderArsiv() {
    const box = $('list-arsiv');
    if (!box) return;
    box.textContent = '';
    syncClearButtons();
    if (state.arsiv === null) {
      box.appendChild(el('div', 'empty', 'Arşiv yükleniyor.'));
      return;
    }
    const raw = ($('q-arsiv') && $('q-arsiv').value) || '';
    const q = M.norm(raw);
    const rows = state.arsiv.filter((i) => !q || M.norm([i.baslik, i.kurum, i.birim].join(' ')).indexOf(q) > -1);
    if (!rows.length) {
      box.appendChild(
        el(
          'div',
          'empty',
          state.arsiv.length
            ? (q ? '“' + raw.trim() + '” aramasıyla eşleşen arşiv kaydı yok.' : 'Aramanızla eşleşen arşiv kaydı yok.')
            : 'Arşivde henüz kayıt yok. Süresi dolan veya kaynaktan kalkan ilanlar burada saklanır.'
        )
      );
      return;
    }
    box.appendChild(el('p', 'hint', rows.length + ' arşiv kaydı' + (rows.length > 60 ? ', ilk 60 tanesi gösteriliyor.' : '.')));
    rows.slice(0, 60).forEach((i) => box.appendChild(kart(i, null, { arsiv: true, arsivNedeni: i.arsivNedeni, tarihsizGizle: true })));
  }

  function renderKaynak() {
    const box = $('list-kaynak');
    if (!box) return;
    box.textContent = '';
    SOURCES.forEach((s) => {
      const d = state.kaynaklar.find((x) => x.id === s.id);
      const c = el('article', 'card source-card reveal-card');
      const baslik = el('div', 'source-head');
      baslik.appendChild(el('h3', null, s.ad));
      if (d) {
        baslik.appendChild(
          el(
            'span',
            'badge ' + (d.durum === 'ok' ? 'ok' : d.durum === 'warn' ? 'warn' : 'bad'),
            d.durum === 'ok' ? 'Çalışıyor' : d.durum === 'warn' ? 'Kısmen' : 'Okunamıyor'
          )
        );
      }
      c.appendChild(baslik);
      c.appendChild(el('p', 'meta source-meta', s.kurum));
      c.appendChild(el('p', 'hint source-description', s.not));
      if (d) {
        c.appendChild(el('p', 'source-message', d.mesaj));
        const satirlar = el('dl', 'source-facts');
        const ekle = (k, v) => {
          if (v) {
            satirlar.appendChild(el('dt', null, k));
            satirlar.appendChild(el('dd', null, v));
          }
        };
        ekle('Son başarılı okuma', fmtZaman(d.sonBasarili) || 'Henüz yok');
        ekle('Son deneme', fmtZaman(d.sonDeneme));
        ekle('Okunan ilan', typeof d.ilanSayisi === 'number' ? String(d.ilanSayisi) : null);
        if (d.tur === 'kayitli-sayfa') ekle('Okuma türü', 'Kaydedilmiş sayfa');
        c.appendChild(satirlar);
      } else {
        c.appendChild(el('p', 'source-message', 'Bu kaynak henüz kontrol edilmedi.'));
      }
      const a = el('a', 'go', null);
      a.href = s.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(document.createTextNode('Resmî sayfayı aç'));
      const ext = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      ext.setAttribute('viewBox', '0 0 24 24');
      ext.setAttribute('width', '14');
      ext.setAttribute('height', '14');
      ext.setAttribute('aria-hidden', 'true');
      ext.setAttribute('class', 'icon-external');
      ext.innerHTML = '<path fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" d="M14 5h5v5M19 5l-9 9M10 5H5v14h14v-5"/>';
      a.appendChild(ext);
      c.appendChild(a);
      box.appendChild(c);
    });
  }

  function renderHepsi() {
    renderIstatistik();
    renderUygun();
    renderTum();
    renderMerkezi();
    renderIskur();
    renderKaynak();
    if (state.arsiv !== null) renderArsiv();
  }

  function setTheme(theme, persist) {
    const koyu = theme === 'dark';
    document.documentElement.setAttribute('data-theme', koyu ? 'dark' : 'light');
    const t = $('theme-toggle');
    if (t) {
      t.setAttribute('aria-pressed', koyu ? 'true' : 'false');
      t.setAttribute('aria-label', koyu ? 'Açık temaya geç' : 'Koyu temaya geç');
      const label = t.querySelector('.theme-label');
      if (label) label.textContent = koyu ? 'Açık' : 'Koyu';
    }
    const mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.setAttribute('content', koyu ? '#07111f' : '#0a1f44');
    if (persist) {
      try {
        localStorage.setItem('kpssataman-theme', koyu ? 'dark' : 'light');
      } catch (e) {}
    }
  }

  function initTheme() {
    let tercih = 'light';
    try {
      tercih = localStorage.getItem('kpssataman-theme') === 'dark' ? 'dark' : 'light';
    } catch (e) {}
    setTheme(tercih, false);
    const toggle = $('theme-toggle');
    if (toggle) {
      toggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        setTheme(next, true);
      });
    }
  }

  function paintTypes() {
    document.querySelectorAll('#types button').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.level === state.level ? 'true' : 'false');
    });
    const sl = $('score-label');
    const rp = $('results-point');
    if (sl) sl.textContent = 'KPSS puanınız (' + state.pt + ')';
    if (rp) rp.textContent = state.pt;
  }

  function closeMobileMenu() {
    const nav = $('tabs');
    const toggle = $('menu-toggle');
    if (nav) nav.classList.remove('open');
    if (toggle) {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Menüyü aç');
    }
    document.body.classList.remove('nav-open');
  }

  function openMobileMenu() {
    const nav = $('tabs');
    const toggle = $('menu-toggle');
    if (nav) nav.classList.add('open');
    if (toggle) {
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', 'Menüyü kapat');
    }
    document.body.classList.add('nav-open');
  }

  function showTab(name) {
    if (!TABS.includes(name)) return;
    document.querySelectorAll('[data-tab]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.tab === name ? 'true' : 'false');
    });
    TABS.forEach((t) => {
      const sec = $('tab-' + t);
      if (sec) sec.hidden = t !== name;
    });
    try {
      history.replaceState(null, '', '#' + name);
    } catch (e) {}
    if (name === 'arsiv' && state.arsiv === null) arsivYukle();
    closeMobileMenu();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function arsivYukle() {
    fetch('data/arsiv.json', { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        state.arsiv = Array.isArray(d.arsiv) ? d.arsiv : [];
        renderArsiv();
      })
      .catch(() => {
        state.arsiv = [];
        renderArsiv();
      });
  }

  function durumBandi(d) {
    const s = $('status');
    if (!s) return;
    const notlar = [];
    const ok = state.kaynaklar.filter((k) => k.durum === 'ok').length;
    if (state.kaynaklar.length && ok === 0) {
      notlar.push('Şu anda hiçbir kaynaktan ilan okunamıyor. Aşağıdaki liste boş olabilir. Güncel ilanlar için resmî kaynakları doğrudan ziyaret edin.');
    } else if (state.kaynaklar.length && ok < state.kaynaklar.length) {
      notlar.push(state.kaynaklar.length - ok + ' kaynak tam okunamıyor. Listelenen ilanlar yalnızca okunabilen kaynaklara dayanır.');
    }
    if (d.guncelleme) {
      const saat = (Date.now() - new Date(d.guncelleme).getTime()) / 3600000;
      if (saat > STALE_SAAT) notlar.push('Veri ' + Math.floor(saat) + ' saattir güncellenmedi. İlanlar güncel olmayabilir.');
    }
    s.textContent = notlar.join(' ');
  }

  function illeriDoldur() {
    const sel = $('f-il');
    if (!sel) return;
    while (sel.options.length > 1) sel.remove(1);
    const iller = [...new Set(state.ilanlar.map((i) => i.il).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    iller.forEach((il) => {
      const o = el('option', null, il);
      o.value = il;
      sel.appendChild(o);
    });
  }

  function initMobileNav() {
    const nav = $('tabs');
    const toggle = $('menu-toggle');
    if (!nav || !toggle) return;

    toggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (nav.classList.contains('open')) closeMobileMenu();
      else openMobileMenu();
    });

    document.addEventListener('click', (e) => {
      if (!nav.classList.contains('open')) return;
      if (nav.contains(e.target) || toggle.contains(e.target)) return;
      closeMobileMenu();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeMobileMenu();
    });
  }

  function resetFilters() {
    ['q', 'f-pmin', 'f-pmax'].forEach((id) => {
      if ($(id)) $(id).value = '';
    });
    ['f-level', 'f-pt', 'f-kat', 'f-il', 'f-src'].forEach((id) => {
      if ($(id)) $(id).value = '';
    });
    ['f-yeni', 'f-yakin'].forEach((id) => {
      if ($(id)) $(id).checked = false;
    });
    syncClearButtons();
    renderTum();
  }

  function scrollToResults() {
    const target = document.querySelector('.results-wrap') || $('list-uygun');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function bindEvents() {
    document.querySelectorAll('#types button').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault();
        state.level = b.dataset.level;
        state.pt = b.dataset.pt;
        paintTypes();
        save();
        renderUygun();
      });
    });

    const finder = $('finder');
    if (finder) {
      finder.addEventListener('submit', (e) => {
        e.preventDefault();
        state.score = ($('score') && $('score').value) || '';
        state.bolum = ($('bolum') && $('bolum').value) || '';
        state.kodlar = ($('kodlar') && $('kodlar').value) || '';
        save();
        renderUygun();
        scrollToResults();
      });
    }

    [['score', 'score'], ['bolum', 'bolum'], ['kodlar', 'kodlar']].forEach((p) => {
      const node = $(p[0]);
      if (!node) return;
      node.addEventListener('input', function () {
        state[p[1]] = this.value;
        save();
        renderUygun();
      });
    });

    const hepsi = $('f-hepsi');
    if (hepsi) {
      hepsi.addEventListener('change', function () {
        state.hepsi = this.checked;
        renderUygun();
      });
    }

    const filterForm = $('filter-form');
    if (filterForm) {
      filterForm.addEventListener('submit', (e) => {
        e.preventDefault();
        renderTum();
        const list = $('list-tum');
        if (list) list.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    ['q', 'f-level', 'f-src', 'f-pt', 'f-kat', 'f-il', 'f-yeni', 'f-yakin', 'f-pmin', 'f-pmax'].forEach((id) => {
      const node = $(id);
      if (!node) return;
      const evt = node.tagName === 'SELECT' || node.type === 'checkbox' ? 'change' : 'input';
      node.addEventListener(evt, () => {
        syncClearButtons();
        renderTum();
      });
    });

    const qClear = $('q-clear');
    if (qClear) {
      qClear.addEventListener('click', (e) => {
        e.preventDefault();
        if ($('q')) $('q').value = '';
        syncClearButtons();
        renderTum();
        if ($('q')) $('q').focus();
      });
    }

    const filterReset = $('filter-reset');
    if (filterReset) {
      filterReset.addEventListener('click', (e) => {
        e.preventDefault();
        resetFilters();
      });
    }

    const arsivForm = $('arsiv-form');
    if (arsivForm) {
      arsivForm.addEventListener('submit', (e) => {
        e.preventDefault();
        renderArsiv();
      });
    }

    const qArsiv = $('q-arsiv');
    if (qArsiv) {
      qArsiv.addEventListener('input', () => {
        syncClearButtons();
        renderArsiv();
      });
    }

    const qArsivClear = $('q-arsiv-clear');
    if (qArsivClear) {
      qArsivClear.addEventListener('click', (e) => {
        e.preventDefault();
        if ($('q-arsiv')) $('q-arsiv').value = '';
        syncClearButtons();
        renderArsiv();
        if ($('q-arsiv')) $('q-arsiv').focus();
      });
    }

    document.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault();
        showTab(b.dataset.tab);
      });
    });

    document.querySelectorAll('[data-footer-tab]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        showTab(a.getAttribute('data-footer-tab'));
      });
    });
  }

  function init() {
    load();
    initTheme();
    initMobileNav();

    if ($('score')) $('score').value = state.score;
    if ($('bolum')) $('bolum').value = state.bolum;
    if ($('kodlar')) $('kodlar').value = state.kodlar;
    paintTypes();

    const fSrc = $('f-src');
    if (fSrc) {
      SOURCES.forEach((s) => {
        const o = el('option', null, s.ad);
        o.value = s.id;
        fSrc.appendChild(o);
      });
    }

    const fKat = $('f-kat');
    if (fKat) {
      Object.keys(KATEGORI).forEach((k) => {
        const o = el('option', null, KATEGORI[k]);
        o.value = k;
        fKat.appendChild(o);
      });
    }

    bindEvents();
    setLoading(true);
    renderHepsi();
    syncClearButtons();

    const h = (location.hash || '').replace('#', '');
    if (TABS.includes(h)) showTab(h);

    fetch('data/ilanlar.json', { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d) => {
        state.ilanlar = Array.isArray(d.ilanlar) ? d.ilanlar : [];
        state.kaynaklar = Array.isArray(d.kaynaklar) ? d.kaynaklar : [];
        state.meta = d;
        state.yuklendi = true;
        const k = fmtZaman(d.guncelleme);
        const b = fmtZaman(d.sonBasarili);
        const updated = $('updated');
        if (updated) {
          updated.textContent = k
            ? 'Son kontrol: ' + k + (b ? ' · Son başarılı okuma: ' + b : ' · Henüz başarılı okuma yok')
            : '';
        }
        illeriDoldur();
        durumBandi(d);
        renderHepsi();
        setLoading(false);
      })
      .catch(() => {
        state.yuklendi = true;
        const s = $('status');
        if (s) {
          s.textContent =
            'İlan listesi yüklenemedi. Güncel duyurular için ilgili kurumların resmî internet sitelerini ziyaret edebilirsiniz.';
        }
        renderHepsi();
        setLoading(false);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
