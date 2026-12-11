(function () {
  'use strict';

  const M = window.KPSSMatch;
  const TABS = ['uygun', 'tum', 'merkezi', 'iskur', 'arsiv', 'kaynak'];
  const LEVELS = M.LEVELS;
  const KATEGORI = { memur: 'Memur', sozlesmeli: 'Sözleşmeli personel', isci: 'İşçi', universite: 'Üniversite', belediye: 'Belediye', bakanlik: 'Bakanlık', merkezi: 'Merkezi yerleştirme', diger: 'Diğer' };
  const KEY = 'kpssataman-v2';
  const STALE_SAAT = 36;

  const SOURCES = [
    { id: 'takvim', ad: 'Kamu İlan Takvimi', kurum: 'kamuilantakvimi.com', url: 'https://www.kamuilantakvimi.com/', not: 'Ek kaynak: SBB, Kariyer Kapısı ve İŞKUR listesinde bulunmayan açık ilanlar. Resmî ilandan doğrulayın.' },
    { id: 'kamuilan', ad: 'SBB Kamu İlanları', kurum: 'Strateji ve Bütçe Başkanlığı', url: 'https://kamuilan.sbb.gov.tr/', not: 'Kamu kurumlarının personel alım duyuruları.' },
    { id: 'kariyerkapisi', ad: 'Kariyer Kapısı İşe Alım', kurum: 'Cumhurbaşkanlığı İnsan Kaynakları Ofisi', url: 'https://kariyerkapisi.gov.tr/isealim', not: 'Kamu kurumlarının personel alım ilanları ve başvuru süreçleri.' },
    { id: 'iskur', ad: 'İŞKUR Açık İş İlanları', kurum: 'Türkiye İş Kurumu', url: 'https://esube.iskur.gov.tr/Istihdam/AcikIsIlanAra.aspx', not: 'Kamu işçisi alımları dahil olmak üzere yayımlanan açık iş ilanları.' },
    { id: 'osym', ad: 'ÖSYM', kurum: 'Ölçme, Seçme ve Yerleştirme Merkezi Başkanlığı', url: 'https://www.osym.gov.tr/SinavGrubu/Menu/338', not: 'KPSS merkezi yerleştirme tercih kılavuzları ve sonuçları. Bu duyurular kurumların doğrudan personel alımlarından ayrı değerlendirilir.' },
    { id: 'resmigazete', ad: 'Resmî Gazete', kurum: 'Resmî Gazete', url: 'https://www.resmigazete.gov.tr/ilanlar', not: 'Kamu kurumlarının Resmî Gazete\'de yayımladığı resmi ilanlar.' },
  ];
  const kaynakAdi = (id) => { const s = SOURCES.find((x) => x.id === id); return s ? s.ad : id === 'manuel' ? 'Elle eklendi' : id || 'Kaynak'; };

  const state = {
    level: 'lisans', pt: 'P3', score: '', bolum: '', kodlar: '', il: '', anahtar: '', hepsi: false, hizli: '',
    ilanlar: [], arsiv: null, kaynaklar: [], meta: {}, yuklendi: false,
  };
  const $ = (id) => document.getElementById(id);
  // Yazarken her tuşta tüm listeyi yeniden çizmek yerine kısa bir bekleme sonrası bir kez çizilir.
  const beklet = (fn, ms) => { let t; return function () { clearTimeout(t); t = setTimeout(fn, ms || 180); }; };

  /* ---------- Yardımcılar ---------- */
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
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
  const gunBicimi = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' });
  const gunTR = (iso) => { if (!iso) return null; const d = new Date(iso); return isNaN(d) ? null : gunBicimi.format(d); };
  const kalan = (i) => M.daysLeft(i);
  // Son başvuru tarihi kaynakta yayımlanmayan ilanlar, kaynakta listelendiği sürece aktif sayılır; tarih açıkça "doğrulayın" notuyla gösterilir.
  const aktifMi = (i) => !i.sonBasvuru || i.sonBasvuru >= M.today();
  const resmiUrl = (i) => i.basvuruUrl || i.url;
  const kaynakDisi = (i) => i.kaynak === 'osym' || i.kaynak === 'iskur' || i.kategori === 'merkezi';
  const sonBasvuruSirasi = (a, b) => (a.sonBasvuru || '9999') < (b.sonBasvuru || '9999') ? -1 : (a.sonBasvuru || '9999') > (b.sonBasvuru || '9999') ? 1 : 0;

  // Sorgu bilgileri (puan, bölüm, il vb.) bilerek saklanmaz: site her açılışta boş başlar.
  function save() {}
  function load() {
    try { localStorage.removeItem(KEY); } catch (e) {}
  }
  function profil() {
    return { level: state.level, pt: state.pt, score: num(state.score), bolum: state.bolum, kodlar: state.kodlar.split(/[\s,;]+/).filter(Boolean) };
  }

  /* ---------- Kart ---------- */
  const DURUM = {
    uygun: { sinif: 'ok', etiket: 'Koşullar karşılanıyor' },
    kontrol: { sinif: 'warn', etiket: 'Koşulları kontrol edin' },
    uygunDegil: { sinif: 'bad', etiket: 'Koşullar karşılanmıyor' },
  };
  const NEDEN_ETIKET = { ok: 'Uygun', eksik: 'Kontrol edin', ret: 'Uygun değil' };

  function kart(i, sonuc, secenek) {
    secenek = secenek || {};
    const c = el('article', 'card');
    c.style.setProperty('--i', Math.min(secenek.sira || 0, 12));
    if (sonuc) c.classList.add('card-' + DURUM[sonuc.durum].sinif);
    const baslikSatiri = el('div', 'card-head');
    baslikSatiri.appendChild(el('h3', null, i.baslik || 'İlan'));
    if (sonuc) baslikSatiri.appendChild(el('span', 'badge ' + DURUM[sonuc.durum].sinif, DURUM[sonuc.durum].etiket));
    c.appendChild(baslikSatiri);

    const kurum = [i.kurum, i.birim].filter(Boolean).join(' · ');
    if (kurum) c.appendChild(el('p', 'card-org', kurum));

    const bas = fmtTarih(i.baslangicTarihi), yay = fmtTarih(i.yayinTarihi), son = fmtTarih(i.sonBasvuru);
    const d = kalan(i);
    const gerekli = !secenek.tarihsizGizle;
    const olgular = el('dl', 'facts');
    const olgu = (k, v, cls) => {
      if (!v) return;
      const w = el('div', cls || null);
      w.appendChild(el('dt', null, k)); w.appendChild(el('dd', null, v)); olgular.appendChild(w);
    };
    const ib = ilBilgisi(i);
    olgu('İl', i.il || (ib && ib.tahmin ? ib.iller[0] + ' (kurum adından)' : null));
    olgu('Kadro', i.kadro);
    olgu('Kontenjan', Number.isInteger(i.kontenjan) ? String(i.kontenjan) : null);
    const ogr = (i.ogrenim && i.ogrenim.length) ? i.ogrenim : i.ogrenimMetin;
    olgu('Öğrenim', ogr && ogr.length ? ogr.map((l) => LEVELS[l] || l).join(' / ') + (i.ogrenim && i.ogrenim.length ? '' : i.ekKaynak ? ' (' + i.ekKaynak.ad + ')' : ' (ilan metninde geçen)') : null);
    const pt = i.puanTuru || (i.ptMetin && i.ptMetin.length ? i.ptMetin.join(' / ') : null);
    olgu('Puan', [pt, typeof i.tabanPuan === 'number' ? 'taban ' + fmtPuan(i.tabanPuan) : null].filter(Boolean).join(' · ') || null);
    olgu('KPSS', i.kpssNotu);
    olgu('Başlangıç', bas);
    if (!bas) olgu('Yayım tarihi', yay);
    if (son) olgu('Son başvuru', son + (d === null ? '' : d < 0 ? ' (süresi doldu)' : d === 0 ? ' (son gün bugün)' : ' (' + d + ' gün kaldı)'), d !== null && d >= 0 && d <= 3 ? 'urgent' : null);
    else if (gerekli) olgu('Son başvuru', 'Resmi ilandan doğrulayın');
    if (olgular.childNodes.length) c.appendChild(olgular);

    if (gerekli && !i.sartlar && !i.ekKaynak && i.kaynak !== 'kamuilan') {
      const eksikNot = i._detay === 'yukleniyor' ? 'Başvuru şartları ilan sayfasından okunuyor…'
        : i.kaynak === 'iskur' ? 'Öğrenim ve diğer şartlar İŞKUR ilan sayfasında yer alır. Resmi sayfadan ilan numarasıyla arayın.'
        : i.kaynak === 'kamuilan' ? 'SBB listesi başvuru şartlarını vermiyor ve ek kaynakta bu ilan için güvenle eşleşen bir kayıt bulunamadı. Şartları SBB Kamu İlanları’nda kurum adıyla aratarak inceleyin.'
        : 'Başvuru şartları (öğrenim, puan, kontenjan, tarih) bu tarayıcıdan okunamadı. “Resmi İlanı Gör” ile ilan sayfasında inceleyin.';
      c.appendChild(el('p', 'note-missing', eksikNot));
    }
    if (i.sartlar) {
      const det = el('details', 'ilan-metni');
      det.appendChild(el('summary', null, 'İlan metni ve başvuru şartları'));
      det.appendChild(el('div', 'metin', i.sartlar));
      c.appendChild(det);
    }

    const b = el('div', 'badges');
    (i.kaynaklar && i.kaynaklar.length ? i.kaynaklar : [i.kaynak]).forEach((k) => b.appendChild(el('span', 'badge', kaynakAdi(k))));
    if (i.kategori && KATEGORI[i.kategori] && i.kategori !== 'diger') b.appendChild(el('span', 'badge', KATEGORI[i.kategori]));
    if (secenek.arsivNedeni) b.appendChild(el('span', 'badge warn', 'Arşiv nedeni: ' + secenek.arsivNedeni));
    c.appendChild(b);

    if (sonuc) {
      const det = el('details', 'reasons');
      det.open = true;
      det.appendChild(el('summary', null, 'Eşleşme Ayrıntısı'));
      const ul = el('ul');
      const KONU = [[/öğrenim/i, 'Öğrenim düzeyi'], [/puan türü/i, 'Puan türü'], [/taban/i, 'Taban puan'], [/bölüm|program/i, 'Bölüm / program'], [/nitelik/i, 'Nitelik kodu']];
      const konuBul = (m) => { const k = KONU.find((x) => x[0].test(m)); return k ? k[1] : null; };
      const eksikler = sonuc.nedenler.filter((n) => n.t === 'eksik' && konuBul(n.m));
      const grupla = eksikler.length >= 2;
      sonuc.nedenler.forEach((n) => {
        if (grupla && eksikler.includes(n)) return;
        const li = el('li', 'reason-' + n.t);
        li.appendChild(el('b', null, NEDEN_ETIKET[n.t] + ': '));
        li.appendChild(document.createTextNode(n.m));
        ul.appendChild(li);
      });
      if (grupla) {
        const li = el('li', 'reason-eksik');
        li.appendChild(el('b', null, 'Kontrol edin: '));
        li.appendChild(document.createTextNode('Okunamadı: ' + eksikler.map((n) => konuBul(n.m).toLocaleLowerCase('tr')).join(', ') + '.'));
        ul.appendChild(li);
      }
      det.appendChild(ul);
      c.appendChild(det);
    }

    const alt = el('div', 'card-foot');
    const z = fmtZaman(i.sonKontrol);
    alt.appendChild(el('span', 'trace', (z ? 'Son kontrol: ' + z : '')));
    if (i.ekKaynak) {
      const n = el('span', 'trace', '');
      const l = el('a', '', i.ekKaynak.ad);
      l.href = i.ekKaynak.url; l.target = '_blank'; l.rel = 'noopener noreferrer';
      n.appendChild(document.createTextNode('Ek bilgi (' + i.ekKaynak.alanlar.join(', ') + '): ')); n.appendChild(l);
      n.title = 'Resmî ilandan doğrulayın.';
      alt.appendChild(n);
    }
    // SBB Kamu İlanları ilan başına bağlantı vermez; ana sayfaya yönlendirmek yanıltıcıdır, bu yüzden düğme konmaz.
    const genelSayfa = !i.basvuruUrl && i.kaynak === 'kamuilan';
    const takvimIlani = i.kaynak === 'takvim';
    if (genelSayfa && i.ekKaynak) {
      const a = el('a', 'go', 'İlan Ayrıntısı');
      a.href = i.ekKaynak.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.title = i.ekKaynak.ad + ' sayfasındaki bu ilanın kaydı. Resmî ilandan doğrulayın.';
      alt.appendChild(a);
    } else if (genelSayfa) {
      alt.appendChild(el('span', 'trace', 'Doğrudan bağlantı yok: SBB Kamu İlanları’nda kurum adıyla aratın.'));
    } else if (i.kaynak === 'iskur') {
      // İŞKUR ilan başına bağlantı vermez; genel arama sayfasını "ilanın kendisi" gibi göstermeyiz.
      const no = ((i.birim || '').match(/ilan no:\s*(\d+)/i) || [])[1];
      const a = el('a', 'go', 'İŞKUR’da İlan Ara');
      a.href = resmiUrl(i); a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.title = no ? 'Açılan sayfada ' + no + ' numaralı ilanı aratın.' : 'Açılan sayfada kurum adıyla aratın.';
      alt.appendChild(a);
      if (no) alt.insertBefore(el('span', 'trace', 'İlan no: ' + no), a);
    } else if (takvimIlani) {
      const a = el('a', 'go', 'Kamu İlan Takvimi’nde Aç');
      a.href = i.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.title = 'Resmî ilandan doğrulayın.';
      alt.appendChild(a);
    } else {
      const a = el('a', 'go', secenek.arsiv ? 'Resmi Sayfayı Aç' : 'Resmi İlanı Gör');
      a.href = resmiUrl(i); a.target = '_blank'; a.rel = 'noopener noreferrer';
      alt.appendChild(a);
    }
    c.appendChild(alt);
    return c;
  }

  /* ---------- Boş durumlar ---------- */
  function kaynakOzeti() {
    const hatali = state.kaynaklar.filter((k) => k.durum !== 'ok').length;
    if (!state.kaynaklar.length) return '';
    return hatali ? ' Şu anda ' + hatali + ' kaynak tam okunamıyor (toplam ' + state.kaynaklar.length + ' kaynak). Ayrıntı için “Kaynaklar” sekmesine bakın.' : '';
  }
  function bos(container, metin, buton) {
    const empty = el('div', 'empty');
    empty.appendChild(el('p', null, metin));
    if (buton !== false) {
      const button = el('button', 'empty-action', 'Kaynakları Görüntüle');
      button.type = 'button';
      button.addEventListener('click', () => showTab('kaynak'));
      empty.appendChild(button);
    }
    container.appendChild(empty);
  }
  const VERI_YOK = () => {
    const n = state.ilanlar.filter((i) => i.kaynak === 'iskur' && aktifMi(i)).length;
    return 'Memur ve sözleşmeli kadrolar için doğrulanmış aktif ilan şu anda yok. Bu, kurumların ilan yayımlamadığı anlamına gelmez.' + (n ? ' İŞKUR sekmesinde ' + n + ' açık kamu işçi ilanı var.' : '') + kaynakOzeti() + ' Güncel duyurular için resmi kaynakları inceleyin.';
  };

  /* ---------- Listeler ---------- */
  function aktifIlanlar() { return state.ilanlar.filter((i) => !kaynakDisi(i) && aktifMi(i)); }

  const sayiAnimasyonu = {};
  function sayiYaz(node, hedef, anahtar) {
    const onceki = sayiAnimasyonu[anahtar] || 0;
    sayiAnimasyonu[anahtar] = hedef;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || onceki === hedef) { node.textContent = String(hedef); return; }
    const t0 = performance.now(), sure = 900;
    (function adim(t) {
      const k = Math.min(1, (t - t0) / sure), e = 1 - Math.pow(1 - k, 3);
      node.textContent = String(Math.round(onceki + (hedef - onceki) * e));
      if (k < 1) requestAnimationFrame(adim);
    })(t0);
  }

  function renderIstatistik() {
    const kutu = $('stats'); kutu.textContent = '';
    const aktif = aktifIlanlar();
    const iskur = state.ilanlar.filter((i) => i.kaynak === 'iskur' && aktifMi(i));
    const bugun = M.today();
    const hepsi = aktif.concat(iskur);
    const yeni = hepsi.filter((i) => gunTR(i.ilkGorulme) === bugun).length;
    const yaklasan = hepsi.filter((i) => { const d = kalan(i); return d !== null && d >= 0 && d <= 7; }).length;
    const calisan = state.kaynaklar.filter((k) => k.durum === 'ok').length;
    const toplamKaynak = state.kaynaklar.length || SOURCES.length;
    const ogeler = [
      ['Aktif İlan', aktif.length, 'Memur ve sözleşmeli kadrolar'],
      ['İŞKUR İlanı', iskur.length, 'Kamu işçi alımları'],
      ['Bugün Eklenen', yeni, 'İlk kez görülen ilan'],
      ['Süresi Yaklaşan', yaklasan, '7 gün içinde bitiyor'],
      ['Okunan Kaynak', calisan, toplamKaynak + ' kaynaktan'],
    ];
    ogeler.forEach((o, n) => {
      const s = el('div', 'stat'); s.style.setProperty('--i', n);
      s.appendChild(el('span', 'stat-label', o[0]));
      const v = el('strong', 'stat-value', '–');
      if (state.yuklendi) sayiYaz(v, o[1], o[0]);
      s.appendChild(v);
      s.appendChild(el('small', null, o[2]));
      kutu.appendChild(s);
    });
  }

  // İlan metninden okunan şart yalnızca olumlu kanıt olarak kullanılır: kullanıcının düzeyi/puan türü metinde geçiyorsa eşleşir,
  // geçmiyorsa çelişki sayılmaz, "kontrol edin" kalır (metinden öğrenim çıkarmak kesin değildir).
  function metinKanitli(i, p) {
    const k = Object.assign({}, i);
    if (!(k.ogrenim && k.ogrenim.length) && k.ogrenimMetin && k.ogrenimMetin.indexOf(p.level) > -1) k.ogrenim = [p.level];
    if (!k.puanTuru && k.ptMetin && k.ptMetin.indexOf(p.pt) > -1) k.puanTuru = p.pt;
    return k;
  }

  // İlanın ili: kaynaktan gelen il, yoksa kurum/başlıkta tam olarak bir il adı geçiyorsa o il (ör. "Mersin Üniversitesi").
  let ilListesi = null;
  function ilAdlari() {
    if (!ilListesi) ilListesi = [...$('il').options].map((o) => o.value).filter(Boolean).map((x) => ({ ad: x, n: M.norm(x) }));
    return ilListesi;
  }
  // Adında il geçmeyen yerel kurumlar için bilinen il eşleşmeleri (ilçe belediyeleri ve üniversiteler). Yalnızca emin olunanlar.
  const YEREL_IL = [['bergama', 'İzmir'], ['akhisar', 'Manisa'], ['eyyübiye', 'Şanlıurfa'], ['karatay', 'Konya'], ['ula belediye', 'Muğla'], ['mudurnu', 'Bolu'], ['gerede', 'Bolu'],
    ['eleşkirt', 'Ağrı'], ['gaziosmanpaşa', 'İstanbul'], ['zeytinburnu', 'İstanbul'], ['safranbolu', 'Karabük'], ['mucur', 'Kırşehir'], ['akseki', 'Antalya'], ['gündoğmuş', 'Antalya'],
    ['selçuk üniversitesi', 'Konya'], ['munzur', 'Tunceli'], ['alanya', 'Antalya'], ['boğaziçi', 'İstanbul'], ['inönü üniversitesi', 'Malatya'], ['çukurova üniversitesi', 'Adana'],
    ['akdeniz üniversitesi', 'Antalya'], ['necmettin erbakan', 'Konya'], ['karamanoğlu', 'Karaman'], ['gebze teknik', 'Kocaeli'], ['marmara üniversitesi', 'İstanbul'],
    ['karadeniz teknik', 'Trabzon'], ['tarsus', 'Mersin'], ['istiklal bilim', 'Kahramanmaraş'], ['bandırma', 'Balıkesir'], ['mersin üniversitesi', 'Mersin']].map((x) => [M.norm(x[0]), x[1]]);
  // Tek bir yere bağlı yerel kurum mu? (belediye, üniversite, il özel idaresi, kalkınma ajansı…) Bunların ili bilinmiyorsa başka ilin ilanı sayılır.
  const yerelKurum = (i) => /belediye|universite|üniversite|il özel idaresi|kalkınma ajansı|valiliği|kaymakamlığı|hastane/.test(M.norm(i.kurum || ''));

  function ilBilgisi(i) {
    if (i._il !== undefined) return i._il;
    let r = null;
    const liste = i.iller && i.iller.length ? i.iller : (i.il && !/\bil$/.test(i.il) ? [i.il] : null);
    if (liste) r = { iller: liste, tahmin: false };
    else {
      const metin = ' ' + M.norm([i.kurum, i.baslik].join(' ')) + ' ';
      const bulunan = ilAdlari().filter((x) => metin.indexOf(' ' + x.n + ' ') > -1 || metin.indexOf(' ' + x.n + 'ın ') > -1 || metin.indexOf(' ' + x.n + 'in ') > -1);
      if (bulunan.length === 1) r = { iller: [bulunan[0].ad], tahmin: true };
      else if (!bulunan.length) { const y = YEREL_IL.find((x) => metin.indexOf(' ' + x[0]) > -1); if (y) r = { iller: [y[1]], tahmin: true }; }
    }
    i._il = r;
    return r;
  }
  // 'evet' (ilanın ili eşleşiyor), 'hayir' (başka il), 'belirsiz' (il bilgisi yok veya birden çok il).
  function ilDurumu(i, il) {
    il = il === undefined ? state.il : il;
    if (!il) return 'evet';
    const b = ilBilgisi(i);
    if (!b) return yerelKurum(i) ? 'hayir' : 'belirsiz'; // ülke geneli çalışan merkezi kurumlar dahil, ili bilinmeyen yerel kurum değil
    return b.iller.some((x) => M.norm(x) === M.norm(il)) ? 'evet' : 'hayir';
  }
  const ilGorunur = (i) => { const d = ilDurumu(i); return d === 'evet' || d === 'belirsiz'; };

  function ozetYaz(o) {
    const n = $('finder-result'); if (!n) return;
    const iskur = state.ilanlar.filter((i) => i.kaynak === 'iskur' && aktifMi(i) && ilGorunur(i)).length;
    n.className = 'finder-result'; n.textContent = '';
    if (!o) return;
    if (o.hata) { n.classList.add('bad'); n.textContent = 'Geçerli bir puan girin. Örnek: 78,250'; return; }
    if (!state.yuklendi) { n.classList.add('info'); n.textContent = 'İlanlar yükleniyor…'; return; }
    n.classList.add('chips');
    const hucre = (sayi, etiket, sinif) => {
      const c = el('div', 'chip ' + sinif);
      c.appendChild(el('strong', null, String(sayi))); c.appendChild(el('span', null, etiket)); n.appendChild(c);
    };
    hucre(o.uygun, 'Koşullar karşılanıyor', 'ok');
    hucre(o.kontrol, 'Kontrol edilmeli', 'warn');
    hucre(iskur, state.il ? 'İŞKUR ilanı (' + state.il + ')' : 'İŞKUR işçi ilanı', 'info');
    n.setAttribute('aria-label', o.uygun + ' ilanda koşullar karşılanıyor, ' + o.kontrol + ' ilanda kontrol edilmeli, İŞKUR’da ' + iskur + ' ilan var.');
  }

  const IPTAL = /\biptal(i|\b)|\biptal edil|duzeltme ilani/;
  const AKADEMIK = /ogretim (uyesi|elemani|gorevlisi)|arastirma gorevlisi|docent|profesor|uzman yardimci|mufettis yardimci|denetmen yardimci|kaymakam|avukat|muhendis|\bhakim\b|\bsavci\b|alan uzmani|uzman personel|\btuba uzmani|restorator|yurt disina gonderilecek|\bpilot\b|\bdoktor\b|\btabip\b|dis hekimi|\beczaci\b|veteriner|psikolog|sosyolog|\bbiyolog|kimyager|\bmimar\b|sehir plancisi|diyetisyen|fizyoterapist|ogretmen|\bmatematikci|istatistikci|\bekonomist|sosyal calismaci|\bdenetci\b|\bsurveyor\b/;
  // Önlisans ister: ortaöğretim mezunu bunlara başvuramaz.
  const ONLISANS = /\btekniker\b|saglik teknikeri|\bprogramci\b|\bteknisyen yardimcisi\b/;
  // Hızlı bölümler: süresi yakında dolanlar (7 gün) ve yeni eklenenler (son 3 gün).
  const yakinMi = (i) => { const d = kalan(i); return d !== null && d >= 0 && d <= 7; };
  const yeniEklendi = (i) => {
    const g = i.yayinTarihi || gunTR(i.ilkGorulme); if (!g) return false;
    const f = (new Date(M.today()) - new Date(g)) / 86400000; return f >= 0 && f <= 3;
  };
  const hizliSuz = (liste) => state.hizli === 'yakin' ? liste.filter(yakinMi) : state.hizli === 'yeni' ? liste.filter(yeniEklendi) : liste;
  const yayinSirasi = (a, b) => (b.yayinTarihi || b.ilkGorulme || '') < (a.yayinTarihi || a.ilkGorulme || '') ? -1 : 1;
  const hizliSirala = (liste, al) => { if (state.hizli === 'yakin') liste.sort((a, b) => sonBasvuruSirasi(al(a), al(b))); else if (state.hizli === 'yeni') liste.sort((a, b) => yayinSirasi(al(a), al(b))); return liste; };
  function hizliYaz(taban) {
    const say = { '': taban.length, yakin: taban.filter(yakinMi).length, yeni: taban.filter(yeniEklendi).length };
    document.querySelectorAll('#hizli button').forEach((b) => {
      const k = b.dataset.hizli; b.setAttribute('aria-pressed', state.hizli === k ? 'true' : 'false');
      const c = b.querySelector('.q-n'); if (c) c.textContent = say[k];
    });
  }

  // Uzun listeler parça parça çizilir: ilk 30 kart hemen, kalanı "Daha fazla göster" ile. Telefonda ve yavaş cihazlarda donmayı önler.
  const SAYFA = 30;
  function ekle(box, liste, olustur) {
    let n = 0;
    const butonYer = el('div', 'more-wrap');
    const parca = () => {
      const son = Math.min(n + SAYFA, liste.length), kes = document.createDocumentFragment();
      for (; n < son; n++) kes.appendChild(olustur(liste[n], n));
      box.insertBefore(kes, butonYer);
      butonYer.textContent = '';
      if (n < liste.length) {
        const b = el('button', 'ghost-btn more-btn', 'Daha fazla göster (' + (liste.length - n) + ' ilan daha)');
        b.type = 'button'; b.addEventListener('click', parca);
        butonYer.appendChild(b);
      }
    };
    box.appendChild(butonYer);
    parca();
  }

  function renderUygun() {
    const box = $('list-uygun'); box.textContent = '';
    const p = profil();
    ozetYaz(null);
    const ara = aramaHazirla(state.anahtar), aramaVar = ara.toks.length > 0;
    // Anahtar kelime (kurum veya meslek): ilan listesini daraltır; puan girilmediyse yalnızca eşleşen ilanlar listelenir.
    let benzer = false;
    const aramaSuz = (liste) => {
      if (!aramaVar) return liste;
      let r = liste.filter((i) => aramaEsles(i, ara, false));
      if (!r.length) { r = liste.filter((i) => aramaEsles(i, ara, true)); benzer = r.length > 0; }
      return r;
    };
    const aramaNotu = (sayi) => (aramaVar ? el('p', 'hint', '“' + state.anahtar.trim() + '” için ' + sayi + ' ilan ' + (benzer ? 'benzer sonuç olarak gösteriliyor (birebir eşleşen ilan yok).' : 'bulundu.')) : null);
    if (p.score === null && aramaVar) {
      const tabanK = aramaSuz(aktifIlanlar().filter(ilGorunur)); hizliYaz(tabanK);
      const bulunan = hizliSirala(hizliSuz(tabanK).slice().sort(sonBasvuruSirasi), (x) => x);
      if (state.score.trim()) ozetYaz({ hata: true });
      if (!bulunan.length) { box.appendChild(el('div', 'empty', '“' + state.anahtar.trim() + '” ile eşleşen aktif ilan bulunamadı. Başka bir kurum veya meslek adı deneyin.')); return; }
      box.appendChild(aramaNotu(bulunan.length));
      box.appendChild(el('p', 'hint', 'Koşullara göre uygunluğu görmek için KPSS puanınızı girin.'));
      ekle(box, bulunan, (i, n) => kart(i, null, { sira: n }));
      return;
    }
    if (p.score === null) { hizliYaz(aktifIlanlar().filter(ilGorunur)); ozetYaz(state.score.trim() ? { hata: true } : null); box.appendChild(el('div', 'empty', 'KPSS puanınızı girin. Öğrenim düzeyiniz, puan türünüz, bölümünüz ve nitelik kodlarınızla karşılaştırılan ilanlar burada listelenir.')); return; }
    const tumHavuz = aktifIlanlar();
    const taban = aramaSuz(tumHavuz.filter(ilGorunur)); hizliYaz(taban);
    const havuz = hizliSuz(taban);
    const ilDisi = tumHavuz.length - tumHavuz.filter(ilGorunur).length;
    if (!havuz.length && state.hizli && taban.length) { ozetYaz({ uygun: 0, kontrol: 0, degil: 0 }); bos(box, state.hizli === 'yakin' ? 'Önümüzdeki 7 gün içinde süresi dolacak ilan görünmüyor.' : 'Son 3 günde eklenen ilan görünmüyor.'); return; }
    if (!havuz.length && aramaVar) { ozetYaz({ uygun: 0, kontrol: 0, degil: 0 }); bos(box, '“' + state.anahtar.trim() + '” ile eşleşen aktif ilan bulunamadı. Başka bir kurum veya meslek adı deneyin.'); return; }
    if (!havuz.length) { ozetYaz({ uygun: 0, kontrol: 0, degil: 0 }); bos(box, tumHavuz.length ? state.il + ' ilinde eşleşen ilan görünmüyor.' + (tumHavuz.some((i) => ilDurumu(i) === 'belirsiz') ? ' ' : '') : VERI_YOK()); return; }
    const sonuclar = M.evaluateAll(havuz.map((i) => metinKanitli(i, p)), p);
    // Ek kaynaktan (Kamu İlan Takvimi) gelen öğrenim / puan türü sizinkiyle uyuşmuyorsa, ilan elenmez ama kartta açıkça uyarılır.
    sonuclar.forEach((r) => {
      const a = r.ilan; if (!a.ekKaynak || !r.sonuc || r.sonuc.durum === 'uygunDegil') return;
      const ogr = a.ogrenimMetin && a.ogrenimMetin.length ? a.ogrenimMetin : null;
      if (ogr && !(a.ogrenim && a.ogrenim.length) && !ogr.includes(p.level)) {
        // Kamu İlan Takvimi'nin öğrenim alanı yapılandırılmış veridir: düzeyiniz yoksa ilan "karşılanmıyor" sayılır (açıklamasıyla).
        r.sonuc = { durum: 'uygunDegil', nedenler: [{ t: 'ret', m: 'Ek kaynağa göre bu ilan yalnızca ' + ogr.map((l) => LEVELS[l] || l).join(' / ') + ' mezunlarına açık; resmî ilandan doğrulayın.' }] };
        return;
      }
      const pts = a.ptMetin && a.ptMetin.length && !a.puanTuru ? a.ptMetin : null;
      if (pts && !pts.includes(p.pt)) r.sonuc.nedenler.push({ t: 'eksik', m: 'Ek kaynakta KPSS türü ' + pts.join(' / ') + ' görünüyor, sizin türünüz ' + p.pt + '; resmî ilandan doğrulayın.' });
    });
    // Akademik kadrolar, uzman/müfettiş yardımcılığı, avukat, mühendis gibi kadrolar en az lisans ister:
    // ortaöğretim ve önlisans mezunlarına uygun sayılmaz, kaynakta öğrenim yazmasa da.
    if (p.level !== 'lisans') {
      sonuclar.forEach((r) => {
        const ham = (r.ilan.kadro || '') + ' ' + (r.ilan.baslik || '');
        if (AKADEMIK.test(fold(M.norm(ham)))) r.sonuc = { durum: 'uygunDegil', nedenler: [{ t: 'ret', m: 'Bu kadro (akademik, pilot, doktor, öğretmen, avukat, mühendis, uzman/müfettiş yardımcılığı vb.) en az lisans öğrenimi ister.' }] };
      });
    }
    if (p.level === 'orta') {
      sonuclar.forEach((r) => {
        const ham = (r.ilan.kadro || '') + ' ' + (r.ilan.baslik || '');
        if (ONLISANS.test(fold(M.norm(ham)))) r.sonuc = { durum: 'uygunDegil', nedenler: [{ t: 'ret', m: 'Bu kadro (tekniker, programcı vb.) en az önlisans öğrenimi ister.' }] };
      });
    }
    const grup = { uygun: [], kontrol: [], uygunDegil: [] };
    sonuclar.forEach((r) => grup[r.sonuc.durum].push(r));
    ozetYaz({ uygun: grup.uygun.length, kontrol: grup.kontrol.length, degil: grup.uygunDegil.length });
    if (state.il) {
      const belirsizSayi = tumHavuz.filter((i) => ilDurumu(i) === 'belirsiz').length;
      box.appendChild(el('p', 'hint', state.il + ' ili için listeleniyor. ' + ilDisi + ' ilan başka illerde.' + (belirsizSayi ? ' Ülke genelinde çalışan merkezi kurumların ' + belirsizSayi + ' ilanı da dahil edildi.' : '')));
    }
    if (aramaVar) box.appendChild(aramaNotu(havuz.length));
    box.appendChild(el('p', 'hint', grup.uygun.length + ' ilanda tüm koşullar karşılanıyor, ' + grup.kontrol.length + ' ilanda bazı koşullar kontrol edilmeli, ' + grup.uygunDegil.length + ' ilan koşullarınızı karşılamıyor.'));
    const bolumler = [
      ['uygun', 'Koşullar karşılanıyor', 'Bu ilanlarda öğrenim, puan türü, puan, bölüm ve nitelik şartlarının tamamı okunabildi ve sizinle uyuşuyor.'],
      ['kontrol', 'Koşulları kontrol edin', 'Çelişen bir şart yok. Ancak bazı şartlar kaynakta makine tarafından okunabilir biçimde yayımlanmıyor (örneğin Kariyer Kapısı ilan şartları görsel olarak verilir) veya bilgi girmediniz. Resmi ilan metnini inceleyin.'],
    ];
    if (state.hepsi) bolumler.push(['uygunDegil', 'Koşulları karşılamıyor', 'En az bir şart sizinle uyuşmuyor. Ayrıntıyı kartta görebilirsiniz.']);
    bolumler.forEach((g) => {
      if (!grup[g[0]].length) return;
      const h = el('div', 'group-title');
      h.appendChild(el('h3', null, g[1] + ' (' + grup[g[0]].length + ')'));
      h.appendChild(el('p', null, g[2]));
      box.appendChild(h);
      hizliSirala(grup[g[0]], (r) => r.ilan);
      ekle(box, grup[g[0]], (r, n) => kart(r.ilan, r.sonuc, { sira: n }));
    });
    if (!grup.uygun.length && !grup.kontrol.length) {
      box.appendChild(el('div', 'empty', 'Bu profille eşleşen veya kontrol edilebilecek ilan bulunamadı. “Koşulları Karşılamayanları Göster” seçeneğiyle nedenlerine bakabilirsiniz.'));
    }
  }

  /* ---------- Meslek / kadro araması ---------- */
  // Birbirine yakın meslek adları: aranan ifade bu gruplardan birine giriyorsa gruptaki tüm adlar aranır.
  // Türkçe karakter yazılmadan da aranabilsin: ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u (hem aranan hem ilan metni).
  const fold = (t) => t.replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u');
  const SINONIM = [
    ['büro', 'memur', 'sekreter', 'katip', 'ofis', 'veri hazırlama', 'kontrol işletmeni'],
    ['şoför', 'sürücü', 'araç', 'makam şoförü'],
    ['güvenlik', 'koruma', 'bekçi', 'koruma ve güvenlik'],
    ['hemşire', 'ebe', 'sağlık teknikeri', 'sağlık memuru'],
    ['bilişim', 'bilgisayar', 'yazılım', 'sistem', 'programcı'],
    ['temizlik', 'hizmetli', 'destek personeli', 'işçi', 'beden işçisi'],
    ['öğretmen', 'öğretim', 'akademisyen', 'araştırma görevlisi', 'öğretim görevlisi', 'öğretim üyesi', 'doçent', 'profesör'],
    ['avukat', 'hukuk', 'hukukçu', 'müfettiş', 'hakim', 'savcı'],
    ['zabıta', 'zabıta memuru'],
    ['aşçı', 'mutfak', 'yemek', 'garson', 'yemekhane'],
    ['teknisyen', 'tekniker', 'teknik', 'usta', 'operatör'],
    ['mühendis', 'mimar', 'inşaat', 'elektrik', 'makine', 'harita'],
    ['muhasebe', 'mali', 'maliye', 'bütçe', 'sayman', 'vergi', 'uzman yardımcısı'],
    ['pilot', 'havacılık', 'uçak'],
    ['uzman', 'uzman personel', 'alan uzmanı'],
  ].map((g) => g.map((x) => fold(M.norm(x))));
  // Genel kurum sözcükleri tek başına eşleşme sayılmaz ("nüfus müdürlüğü" aranınca her müdürlük gelmesin).
  const DURAK = ['personel', 'personeli', 'alim', 'alimi', 'ilan', 'ilani', 'alacak', 'adet', 'sozlesmeli', 'surekli', 'kamu',
    'mudurlugu', 'mudurluk', 'belediye', 'belediyesi', 'baskanligi', 'baskanlik', 'bakanligi', 'bakanlik', 'genel', 'universitesi', 'kurumu', 'idaresi'].map((x) => fold(M.norm(x)));
  const govdeOf = (t) => t.length >= 7 ? t.slice(0, -2) : t.length >= 5 ? t.slice(0, -1) : t;
  function kelimeAdaylari(tok) {
    const grup = SINONIM.find((g) => g.some((w) => w.indexOf(' ') === -1 && w.length >= 3 && (tok === w || (tok.length >= 4 && (tok.indexOf(w) === 0 || w.indexOf(tok) === 0)))));
    return [...new Set([tok, ...(grup || [])])].map((c) => govdeOf(c));
  }
  function aramaHazirla(q) {
    const toks = fold(M.norm(q)).split(' ').filter(Boolean);
    const adaylar = toks.map(kelimeAdaylari);
    const ozel = toks.map((t) => !DURAK.includes(t));
    return { toks, adaylar, ozel };
  }
  const samanOf = (i) => fold(M.norm([i.baslik, i.kurum, i.birim, i.il, i.kadro, i.sartlar, KATEGORI[i.kategori]].filter(Boolean).join(' ')));
  function aramaEsles(i, a, gevsek) {
    if (!a.toks.length) return true;
    const saman = samanOf(i);
    const var_ = (k) => a.adaylar[k].some((c) => saman.indexOf(c) !== -1);
    // "personel", "alım" gibi genel sözcükler zorunlu sayılmaz; meslek sözcüğü aranır.
    const idx = a.toks.map((_, k) => k);
    const secilen = idx.filter((k) => a.ozel[k]);
    const aranan = secilen.length ? secilen : idx;
    return gevsek ? aranan.some(var_) : aranan.every(var_);
  }

  function renderTum() {
    const box = $('list-tum'); box.textContent = '';
    const ozet = $('tum-ozet'); if (ozet) ozet.textContent = '';
    const q = M.norm($('q').value);
    const lv = $('f-level').value, sr = $('f-src').value, pt = $('f-pt').value, kt = $('f-kat').value, il = $('f-il').value;
    const yeniMi = $('f-yeni').checked, yakinMi = $('f-yakin').checked, sira = $('f-sirala').value;
    const pmin = num($('f-pmin').value), pmax = num($('f-pmax').value);
    const bugun = M.today();
    // Tüm İlanlar: İŞKUR işçi ilanları dahil, yalnızca ÖSYM/merkezi yerleştirme kayıtları ayrı sekmede.
    const havuz = state.ilanlar.filter((i) => i.kaynak !== 'osym' && i.kategori !== 'merkezi' && aktifMi(i));
    if (!havuz.length) { bos(box, VERI_YOK()); renderTarihsizNotu(box); return; }

    // Kesin ölçütler (kaynak, kategori, il, tarih, arama) herkese uygulanır.
    // Öğrenim, puan türü ve taban puan ölçütlerinde bilgisi okunamayan ilanlar elenmez, ayrı grupta gösterilir.
    const ogrenimi = (i) => (i.ogrenim && i.ogrenim.length) ? i.ogrenim : (i.ogrenimMetin || []);
    const puanTuru = (i) => i.puanTuru ? [i.puanTuru] : (i.ptMetin || []);
    const taban = (i) => typeof i.tabanPuan === 'number' ? i.tabanPuan : null;
    const ara = aramaHazirla($('q').value);
    const suz = (gevsek) => havuz.filter((i) => {
      if (sr && i.kaynak !== sr && !(i.kaynaklar || []).includes(sr)) return false;
      if (kt && i.kategori !== kt) return false;
      if (il && ilDurumu(i, il) !== 'evet' && ilDurumu(i, il) !== 'belirsiz') return false;
      if (yeniMi && !(i.ilkGorulme && (new Date(bugun) - new Date(gunTR(i.ilkGorulme))) / 86400000 <= 3)) return false;
      if (yakinMi) { const d = kalan(i); if (d === null || d > 7) return false; }
      if (!aramaEsles(i, ara, gevsek)) return false;
      return true;
    });
    let kesin = suz(false), benzer = false;
    if (!kesin.length && ara.toks.length) { const g = suz(true); if (g.length) { kesin = g; benzer = true; } }
    const esles = [], belirsiz = [];
    kesin.forEach((i) => {
      let belirsizMi = false, ok = true;
      const o = ogrenimi(i), p = puanTuru(i), t = taban(i);
      if (lv) { if (!o.length) belirsizMi = true; else if (!o.includes(lv)) ok = false; }
      if (pt) { if (!p.length) belirsizMi = true; else if (!p.includes(pt)) ok = false; }
      if (pmin !== null) { if (t === null) belirsizMi = true; else if (t < pmin) ok = false; }
      if (pmax !== null) { if (t === null) belirsizMi = true; else if (t > pmax) ok = false; }
      if (!ok) return;
      (belirsizMi ? belirsiz : esles).push(i);
    });
    const sirala = (a, b) => {
      if (sira === 'yeni') return (b.yayinTarihi || '') < (a.yayinTarihi || '') ? -1 : (b.yayinTarihi || '') > (a.yayinTarihi || '') ? 1 : 0;
      if (sira === 'kurum') return String(a.kurum || a.baslik).localeCompare(String(b.kurum || b.baslik), 'tr');
      return sonBasvuruSirasi(a, b);
    };
    esles.sort(sirala); belirsiz.sort(sirala);
    const filtreVar = !!(lv || pt || pmin !== null || pmax !== null);
    const gorunen = esles.length + belirsiz.length;
    const gizliIl = il ? havuz.filter((i) => ilDurumu(i, il) === 'belirsiz').length : 0;
    if (ozet) ozet.textContent = gorunen + ' ilan listeleniyor' + (filtreVar && gorunen ? ': ' + esles.length + ' ilanda ölçütler doğrulandı, ' + belirsiz.length + ' ilanın öğrenim veya puan bilgisi okunamadı.' : '.')
      + (gizliIl ? ' Ülke geneli merkezi kurumların ' + gizliIl + ' ilanı da dahil.' : '');

    if (!esles.length && !belirsiz.length) { box.appendChild(el('div', 'empty', 'Ölçütlerinizle eşleşen ilan bulunamadı. Arama ifadesini kısaltmayı veya filtreleri gevşetmeyi deneyin. Kariyer Kapısı ilan başlıkları çoğu zaman kadro adını içermez, bu yüzden meslek adıyla aranınca sonuç çıkmayabilir.')); renderTarihsizNotu(box); return; }
    const grupBasligi = (baslik, aciklama) => { const h = el('div', 'group-title'); h.appendChild(el('h3', null, baslik)); h.appendChild(el('p', null, aciklama)); box.appendChild(h); };
    if (benzer) grupBasligi('Benzer sonuçlar (' + (esles.length + belirsiz.length) + ')', '“' + $('q').value.trim() + '” ifadesiyle birebir eşleşen ilan yok. İfadenin bir bölümüyle veya benzer meslek adlarıyla eşleşen ilanlar gösteriliyor.');
    if (filtreVar && esles.length) grupBasligi('Ölçütleri doğrulanan ilanlar (' + esles.length + ')', 'Seçtiğiniz öğrenim, puan türü veya puan aralığı ilan bilgisiyle uyuşuyor.');
    ekle(box, esles, (i, n) => kart(i, null, { sira: n }));
    if (belirsiz.length) {
      grupBasligi('Şartı okunamayan ilanlar (' + belirsiz.length + ')', 'Bu ilanlarda öğrenim, puan türü veya taban puan bilgisi okunamadı. Elenmediler. Resmi ilandan şartları kontrol edin.');
      ekle(box, belirsiz, (i, n) => kart(i, null, { sira: n }));
    }
    renderTarihsizNotu(box);
  }

  function renderTarihsizNotu(box) {
    const n = state.ilanlar.filter((i) => !kaynakDisi(i) && !i.sonBasvuru).length;
    if (n) box.appendChild(el('p', 'hint', n + ' ilanın son başvuru tarihi kaynakta yayımlanmıyor. Başvurmadan önce resmi ilandan doğrulayın.'));
  }

  function renderListe(id, tahmin, bosMetin, secenek) {
    const box = $(id); box.textContent = '';
    const rows = state.ilanlar.filter(tahmin).sort((a, b) => (b.yayinTarihi || b.ilkGorulme || '') < (a.yayinTarihi || a.ilkGorulme || '') ? -1 : 1);
    if (!rows.length) { bos(box, bosMetin + kaynakOzeti()); return; }
    box.appendChild(el('p', 'hint', rows.length + ' kayıt bulundu. Başvuru koşullarını ilgili kurumun resmi duyurusundan doğrulayın.'));
    ekle(box, rows, (i, n) => kart(i, null, Object.assign({ sira: n }, secenek)));
  }
  const renderMerkezi = () => renderListe('list-merkezi', (i) => i.kaynak === 'osym' || i.kategori === 'merkezi',
    'Son 90 gün içinde yayımlanmış bir ÖSYM Merkezi Yerleştirme kaydı bulunamadı. Güncel bilgi için ÖSYM’nin resmi duyurularını inceleyin.', { tarihsizGizle: true });
  const renderIskur = () => renderListe('list-iskur', (i) => i.kaynak === 'iskur',
    'Şu anda listelenebilen bir İŞKUR ilanı yok. Güncel açık iş ilanları için İŞKUR’un resmi internet sitesini ziyaret edin.');

  function renderArsiv() {
    const box = $('list-arsiv'); box.textContent = '';
    if (state.arsiv === null) { box.appendChild(el('div', 'empty', 'Arşiv yükleniyor.')); return; }
    const q = M.norm($('q-arsiv').value);
    const rows = state.arsiv.filter((i) => !q || M.norm([i.baslik, i.kurum, i.birim].join(' ')).indexOf(q) > -1);
    if (!rows.length) { box.appendChild(el('div', 'empty', state.arsiv.length ? 'Aramanızla eşleşen arşiv kaydı yok.' : 'Arşivde henüz kayıt yok. Süresi dolan veya kaynaktan kalkan ilanlar burada saklanır.')); return; }
    box.appendChild(el('p', 'hint', rows.length + ' arşiv kaydı' + (rows.length > 60 ? ', ilk 60 tanesi gösteriliyor.' : '.')));
    rows.slice(0, 60).forEach((i) => box.appendChild(kart(i, null, { arsiv: true, arsivNedeni: i.arsivNedeni, tarihsizGizle: true })));
  }

  function renderKaynak() {
    const box = $('list-kaynak'); box.textContent = '';
    SOURCES.forEach((s) => {
      const d = state.kaynaklar.find((x) => x.id === s.id);
      const c = el('article', 'card source-card');
      const baslik = el('div', 'source-head');
      baslik.appendChild(el('h3', null, s.ad));
      if (d) baslik.appendChild(el('span', 'badge ' + (d.durum === 'ok' ? 'ok' : d.durum === 'warn' ? 'warn' : 'bad'), d.durum === 'ok' ? 'Çalışıyor' : d.durum === 'warn' ? 'Kısmen' : 'Okunamıyor'));
      c.appendChild(baslik);
      c.appendChild(el('p', 'meta source-meta', s.kurum));
      c.appendChild(el('p', 'hint source-description', s.not));
      if (d) {
        // Ziyaretçiye teknik ayrıntı gösterilmez: yalnızca son güncelleme ve (okunamıyorsa) kısa neden.
        if (d.durum !== 'ok') c.appendChild(el('p', 'source-message', d.mesaj));
        const satirlar = el('dl', 'source-facts');
        satirlar.appendChild(el('dt', null, 'Son güncelleme'));
        satirlar.appendChild(el('dd', null, fmtZaman(d.sonBasarili) || 'Henüz güncellenmedi'));
        c.appendChild(satirlar);
      } else {
        c.appendChild(el('p', 'source-message', 'Bu kaynak henüz kontrol edilmedi.'));
      }
      const a = el('a', 'go', 'Resmi Sayfayı Aç'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      c.appendChild(a); box.appendChild(c);
    });
  }

  function renderHepsi() {
    // Yalnızca görünen sekme çizilir; diğerleri açıldıklarında çizilir (gizli sekmeler için boşuna DOM üretilmez).
    renderIstatistik();
    const r = SEKME_CIZ[state.sekme || 'uygun']; if (r) r();
    if (state.sekme && state.sekme !== 'uygun') renderUygun();
  }
  const SEKME_CIZ = { uygun: () => renderUygun(), tum: () => renderTum(), merkezi: () => renderMerkezi(), iskur: () => renderIskur(), kaynak: () => renderKaynak() };

  /* ---------- Tema ve sekmeler ---------- */
  function setTheme(theme, persist) {
    const koyu = theme === 'dark';
    const kok = document.documentElement;
    kok.classList.add('tema-gecis');
    clearTimeout(setTheme._t);
    setTheme._t = setTimeout(() => kok.classList.remove('tema-gecis'), 350);
    document.documentElement.setAttribute('data-theme', koyu ? 'dark' : 'light');
    const t = $('theme-toggle');
    if (t) {
      t.setAttribute('aria-pressed', koyu ? 'true' : 'false');
      t.setAttribute('aria-checked', koyu ? 'true' : 'false');
      t.setAttribute('aria-label', koyu ? 'Açık temaya geç' : 'Koyu temaya geç');
    }
    const mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.setAttribute('content', koyu ? '#0B1220' : '#1E3A8A');
    if (persist) { try { localStorage.setItem('kpssataman-theme', koyu ? 'dark' : 'light'); } catch (e) {} }
  }
  function initTheme() {
    let tercih = 'light';
    try { tercih = localStorage.getItem('kpssataman-theme') === 'dark' ? 'dark' : 'light'; } catch (e) {}
    setTheme(tercih, false);
    $('theme-toggle').addEventListener('click', () => setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true));
  }

  function paintTypes() {
    document.querySelectorAll('#types button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.level === state.level ? 'true' : 'false'));
    $('score-label-text').textContent = 'KPSS puanınız (' + state.pt + ')'; $('score-pt').textContent = state.pt;
    $('results-point').textContent = state.pt;
  }

  function showTab(name) {
    document.querySelectorAll('[data-tab]').forEach((b) => { const aktif = b.dataset.tab === name; if (b.tagName === 'A') { if (aktif) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); } else b.setAttribute('aria-pressed', aktif ? 'true' : 'false'); });
    TABS.forEach((t) => { $('tab-' + t).hidden = t !== name; });
    try { history.replaceState(null, '', '#' + name); } catch (e) {}
    state.sekme = name;
    if (state.yuklendi && SEKME_CIZ[name]) SEKME_CIZ[name]();
    if (name === 'arsiv' && state.arsiv === null) arsivYukle();
    window.scrollTo({ top: 0 });
  }

  function arsivYukle() {
    fetch('data/arsiv.json', { cache: 'no-cache' })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => { state.arsiv = Array.isArray(d.arsiv) ? d.arsiv : []; renderArsiv(); })
      .catch(() => { state.arsiv = []; renderArsiv(); });
  }

  /* ---------- Veri yükleme ---------- */
  function durumBandi(d) {
    const s = $('status');
    const notlar = [];
    const ok = state.kaynaklar.filter((k) => k.durum === 'ok').length;
    if (state.kaynaklar.length && ok === 0) notlar.push('Şu anda hiçbir kaynaktan ilan okunamıyor. Aşağıdaki liste boş olabilir. Güncel ilanlar için resmi kaynakları doğrudan ziyaret edin.');
    if (d.guncelleme) {
      const saat = (Date.now() - new Date(d.guncelleme).getTime()) / 3600000;
      if (saat > STALE_SAAT) notlar.push('Veri ' + Math.floor(saat) + ' saattir güncellenmedi. İlanlar güncel olmayabilir.');
    }
    s.textContent = notlar.join(' ');
  }

  function illeriDoldur() {
    const sel = $('f-il');
    if (sel.options.length > 1) return;
    // Türkiye'nin 81 ilinin tamamı sorgu formundaki listeden alınır.
    Array.from($('il').children).forEach((n) => { if (n.value === '') return; sel.appendChild(n.cloneNode(true)); });
  }

  function init() {
    load();
    window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
    initTheme();
    $('score').value = state.score; $('bolum').value = state.bolum; $('kodlar').value = state.kodlar; $('il').value = state.il;
    paintTypes();
    SOURCES.forEach((s) => { const o = el('option', null, s.ad); o.value = s.id; $('f-src').appendChild(o); });
    Object.keys(KATEGORI).forEach((k) => { const o = el('option', null, KATEGORI[k]); o.value = k; $('f-kat').appendChild(o); });

    document.querySelectorAll('#types button').forEach((b) => b.addEventListener('click', () => {
      state.level = b.dataset.level; state.pt = b.dataset.pt; paintTypes(); save(); renderUygun();
    }));
    const bekletUygun = beklet(() => renderUygun(), 180);
    [['score', 'score'], ['bolum', 'bolum'], ['kodlar', 'kodlar']].forEach((p) => $(p[0]).addEventListener('input', function () { state[p[1]] = this.value; save(); bekletUygun(); }));
    $('finder').addEventListener('submit', (e) => {
      e.preventDefault();
      renderUygun();
      const r = $('results'); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('il').addEventListener('change', function () { state.il = this.value; save(); renderUygun(); });
    $('anahtar').addEventListener('input', function () { state.anahtar = this.value; bekletUygun(); });
    document.querySelectorAll('#hizli button').forEach((b) => b.addEventListener('click', () => { state.hizli = b.dataset.hizli; renderUygun(); }));
    $('f-hepsi').addEventListener('change', function () { state.hepsi = this.checked; renderUygun(); });
    const LV_PT = { lisans: 'P3', onlisans: 'P93', orta: 'P94' };
    $('f-level').addEventListener('change', function () { $('f-pt').value = LV_PT[this.value] || ''; });
    ['q', 'f-level', 'f-src', 'f-pt', 'f-kat', 'f-il', 'f-yeni', 'f-yakin', 'f-pmin', 'f-pmax', 'f-sirala'].forEach((id) => $(id).addEventListener('input', id === 'q' || id === 'f-pmin' || id === 'f-pmax' ? beklet(renderTum, 180) : renderTum));
    $('filter-form').addEventListener('submit', (e) => { e.preventDefault(); renderTum(); const o = $('tum-ozet'); if (o) o.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('filter-form').addEventListener('reset', () => setTimeout(renderTum, 0));
    $('q-arsiv').addEventListener('input', renderArsiv);
    document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', (e) => {
      // Bağlantılarda orta tuş, Ctrl/Cmd/Shift tıklaması tarayıcıya bırakılır (yeni sekmede açılır).
      if (b.tagName === 'A' && (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) return;
      e.preventDefault();
      showTab(b.dataset.tab);
    }));
    window.addEventListener('hashchange', () => { const x = (location.hash || '').replace('#', ''); if (TABS.includes(x)) showTab(x); });

    renderHepsi();
    const h = (location.hash || '').replace('#', '');
    if (TABS.includes(h)) showTab(h);

    Promise.all([
      fetchJson('api/ilanlar', 25000).catch(() => null),
      fetchJson('data/ilanlar.json').catch(() => null),
    ]).then(([canli, kayit]) => {
      const d = birlestirVeri(canli, kayit);
      if (!d) throw new Error('veri yok');
      // İptal edilen ilanlar ve kadro bilgisi taşımayan düzeltme duyuruları başvurulacak ilan değildir: listeye alınmaz.
      state.ilanlar = d.ilanlar.filter((i) => !IPTAL.test(fold(M.norm((i.baslik || '') + ' ' + (i.kadro || '')))));
      state.kaynaklar = d.kaynaklar;
      state.meta = d; state.yuklendi = true;
      const k = fmtZaman(d.guncelleme), b = fmtZaman(d.sonBasarili);
      $('updated').textContent = (b || k) ? 'Son güncelleme: ' + (b || k) : '';
      illeriDoldur(); durumBandi(d); renderHepsi();
      detaylariYukle();
      ekBilgiYukle();
    }).catch(() => {
      state.yuklendi = true;
      $('status').textContent = 'İlan listesi yüklenemedi. Güncel duyurular için ilgili kurumların resmi internet sitelerini ziyaret edebilirsiniz.';
      renderHepsi();
    });
  }

  /* ---------- Ek bilgi (Kamu İlan Takvimi, izinle) ---------- */
  // Resmî kaynaktan okunamayan alanlar, güvenle eşleşen kayıtlardan tamamlanır. Başarısız olursa sayfa aynen kalır.
  function ekBilgiYukle() {
    if (!window.KPSSEk) return;
    fetchJson('api/ek-bilgi', 25000).then((d) => {
      if (!d || !Array.isArray(d.kayitlar) || !d.kayitlar.length) return;
      const eklenen = window.KPSSEk.yeniler(state.ilanlar, d.kayitlar, d.kaynak, M.today())
        .filter((i) => !IPTAL.test(fold(M.norm(i.baslik))));
      const yeni = window.KPSSEk.uygula(state.ilanlar, d.kayitlar, d.kaynak).concat(eklenen);
      if (!eklenen.length && !yeni.some((x, n) => x !== state.ilanlar[n])) return; // değişen yoksa yeniden çizme
      state.ilanlar = yeni;
      // Kartlar zaten görünüyor: yeniden çizerken giriş animasyonunu oynatma, kaydırma yeri korunsun.
      const kok = document.documentElement, y = window.scrollY;
      kok.classList.add('yeniden-ciz');
      renderHepsi();
      window.scrollTo(0, y);
      setTimeout(() => kok.classList.remove('yeniden-ciz'), 100);
      const n = yeni.filter((x) => x.ekKaynak).length, dd = $('detay-durum');
      if (dd && !dd.textContent) dd.textContent = n + ' ilanın eksik bilgisi ' + ((d.kaynak && d.kaynak.ad) || 'ek kaynak') + "'nden tamamlandı.";
    }).catch(() => {});
  }

  /* ---------- Kariyer Kapısı ilan ayrıntıları (ziyaretçinin kendi tarayıcısından) ---------- */
  // Kariyer Kapısı ilan şartlarını yurt dışı sunuculara vermiyor. Ziyaretçi Türkiye'deyse tarayıcı resmi servisten okur.
  const KK_API = 'https://api.kariyerkapisi.gov.tr/api';
  const P = window.KPSSParse;
  let detayYenileme = null;

  function kkPost(yol, govde) {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
    return fetch(KK_API + yol, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(govde), signal: c.signal })
      .then((r) => { if (r.status === 204) return null; if (!r.ok) throw new Error(r.status); return r.json(); })
      .finally(() => clearTimeout(t));
  }
  function kkGuid(i) { try { return new URL(i.url).searchParams.get('i'); } catch (e) { return null; } }
  function onbellekOku(g) { try { return JSON.parse(sessionStorage.getItem('kkd1-' + g) || 'null'); } catch (e) { return null; } }
  function onbellekYaz(g, v) { try { sessionStorage.setItem('kkd1-' + g, JSON.stringify(v)); } catch (e) {} }

  function detayUygula(i, d) {
    if (!d) return;
    const metin = P.bbMetin(d.ilanMetni);
    const alt = Array.isArray(d.alt) ? d.alt : [];
    const altMetin = alt.map((a) => P.bbMetin(a.ilanMetni)).join('\n');
    const tum = [metin, altMetin].filter(Boolean).join('\n\n');
    const bit = P.gun(d.bitTarih), bas = P.gun(d.basTarih);
    if (bit) i.sonBasvuru = bit;
    if (bas) i.baslangicTarihi = bas;
    const iller = [], kont = [];
    alt.forEach((a) => (a.kontenjanList || []).forEach((k) => { if (k.il && iller.indexOf(k.il) < 0) iller.push(k.il); if (Number.isInteger(k.kontenjan)) kont.push(k.kontenjan); }));
    if (kont.length) i.kontenjan = kont.reduce((x, y) => x + y, 0);
    if (iller.length) i.iller = iller.map(ILK);
    if (iller.length === 1) i.il = ILK(iller[0]); else if (iller.length > 1) i.il = iller.length + ' il';
    const unvanlar = [...new Set(alt.map((a) => a.unvan).filter(Boolean))];
    if (unvanlar.length) i.kadro = unvanlar.slice(0, 3).join(', ') + (unvanlar.length > 3 ? ' ve ' + (unvanlar.length - 3) + ' unvan daha' : '');
    const sev = P.seviyeler(tum); if (sev.length) i.ogrenimMetin = sev;
    const pt = P.puanTurleri(tum); if (pt.length) i.ptMetin = pt;
    const taban = P.enDusukTaban(tum); if (taban !== null) i.tabanPuan = taban;
    if (tum) i.sartlar = tum.length > 12000 ? tum.slice(0, 12000) + '…' : tum;
    i._il = undefined;
    i._detay = 'tamam';
  }
  const ILK = (x) => String(x || '').toLocaleLowerCase('tr').replace(/(^|[\s/(-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr'));

  async function detayCek(i) {
    const g = kkGuid(i); if (!g) throw new Error('guid');
    let d = onbellekOku(g);
    if (!d) {
      const [ana, alt] = await Promise.all([kkPost('/ilan/GetIlanPreviewPublic', { ilanGuid: g }), kkPost('/altilan/GetAltIlanInfoByIlanIdPublic', { ilanGuid: g }).catch(() => [])]);
      if (!ana) { d = { yok: true }; } else { d = { ilanMetni: ana.ilanMetni, basTarih: ana.basTarih, bitTarih: ana.bitTarih, alt: Array.isArray(alt) ? alt.map((a) => ({ unvan: a.unvan, ilanMetni: a.ilanMetni, kontenjanList: a.kontenjanList })) : [] }; }
      onbellekYaz(g, d);
    }
    if (d.yok) { i._detay = 'yok'; return; }
    detayUygula(i, d);
  }

  function detayYenile() {
    clearTimeout(detayYenileme);
    detayYenileme = setTimeout(() => { renderHepsi(); }, 400);
  }

  async function detaylariYukle() {
    const liste = state.ilanlar.filter((i) => i.kaynak === 'kariyerkapisi' && kkGuid(i));
    const durum = $('detay-durum');
    if (!liste.length) return;
    liste.forEach((i) => { i._detay = 'yukleniyor'; });
    renderHepsi();
    let biten = 0, basarili = 0, hata = 0, durdur = false;
    const yaz = () => { if (durum) durum.textContent = durdur ? '' : 'Başvuru şartları ilan sayfalarından okunuyor: ' + biten + '/' + liste.length; };
    yaz();
    const kuyruk = liste.slice();
    async function isci() {
      while (kuyruk.length && !durdur) {
        const i = kuyruk.shift();
        try { await detayCek(i); basarili++; } catch (e) { hata++; i._detay = 'hata'; }
        biten++; yaz();
        // İlk denemelerin hepsi başarısızsa (ör. tarayıcı servise erişemiyor) boşuna denemeyi bırak.
        if (!basarili && hata >= 3) { durdur = true; }
        if (biten % 6 === 0) detayYenile();
      }
    }
    await Promise.all([isci(), isci(), isci()]);
    liste.forEach((i) => { if (i._detay === 'yukleniyor') i._detay = 'hata'; });
    if (durum) durum.textContent = basarili ? '' : 'Kariyer Kapısı ilan şartları bu tarayıcıdan okunamadı. Şartları her ilanın resmi sayfasında görebilirsiniz.';
    if (durum && basarili && hata) durum.textContent = hata + ' ilanın şartları okunamadı. Onlar için resmi ilan sayfasına bakın.';
    detayYenile();
  }

  function fetchJson(url, ms) {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), ms || 15000);
    return fetch(url, { cache: 'no-cache', signal: c.signal }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).finally(() => clearTimeout(t));
  }

  // Canlı servis esas alınır. Canlı okunamayan bir kaynak için GitHub'dan gelen kayıtlı veri (varsa) kullanılır.
  function birlestirVeri(canli, kayit) {
    const gecerli = (d) => d && Array.isArray(d.ilanlar) && Array.isArray(d.kaynaklar);
    if (!gecerli(canli)) return gecerli(kayit) ? kayit : null;
    if (!gecerli(kayit)) return canli;
    const kayitIlk = new Map(kayit.ilanlar.map((i) => [i.id, i.ilkGorulme]));
    const ilanlar = canli.ilanlar.map((i) => ({ ...i, ilkGorulme: kayitIlk.get(i.id) || i.ilkGorulme }));
    const kaynaklar = canli.kaynaklar.map((k) => {
      if (k.durum !== 'error') return k;
      const eski = kayit.kaynaklar.find((x) => x.id === k.id);
      if (!eski || eski.durum === 'error' || !kayit.ilanlar.some((i) => i.kaynak === k.id)) return k;
      kayit.ilanlar.filter((i) => i.kaynak === k.id).forEach((i) => ilanlar.push(i));
      return eski;
    });
    return { guncelleme: canli.guncelleme, sonBasarili: canli.sonBasarili || kayit.sonBasarili, kaynaklar, ilanlar };
  }
  init();
})();
