// Sentetik test verisi: yalnızca bu dosyada kullanılır, siteye hiçbir zaman girmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { levelsOf, pointTypeOf, cutoffOf, deadlineOf, kontenjanOf, kategoriOf, normalizeIlan, gecersizNeden, extractLinks } from '../scripts/lib/common.mjs';
import { birlestir } from '../scripts/lib/store.mjs';

const M = createRequire(import.meta.url)('../public/assets/match.js');

const tam = (o = {}) => ({ id: 't1', ogrenim: ['onlisans'], puanTuru: 'P93', tabanPuan: 70, bolumler: ['Bilgisayar Programcılığı'], nitelikKodlari: ['3010'], sartlarDogrulandi: true, ...o });
const profil = (o = {}) => ({ level: 'onlisans', pt: 'P93', score: 78, bolum: 'Bilgisayar Programcılığı', kodlar: ['3010'], ...o });

test('tüm şartlar bilinip karşılanıyorsa uygun', () => {
  assert.equal(M.evaluate(tam(), profil()).durum, 'uygun');
});
test('puan düşükse uygunDegil', () => {
  assert.equal(M.evaluate(tam({ tabanPuan: 85 }), profil()).durum, 'uygunDegil');
});
test('öğrenim düzeyi uyuşmazsa uygunDegil', () => {
  assert.equal(M.evaluate(tam({ ogrenim: ['lisans'] }), profil()).durum, 'uygunDegil');
});
test('puan türü uyuşmazsa uygunDegil', () => {
  assert.equal(M.evaluate(tam({ puanTuru: 'P3' }), profil()).durum, 'uygunDegil');
});
test('bölüm listede yoksa uygunDegil, bölüm girilmediyse kontrol', () => {
  assert.equal(M.evaluate(tam({ bolumler: ['Hemşirelik'] }), profil()).durum, 'uygunDegil');
  assert.equal(M.evaluate(tam(), profil({ bolum: '' })).durum, 'kontrol');
});
test('nitelik kodu eşleşmezse uygunDegil', () => {
  assert.equal(M.evaluate(tam({ nitelikKodlari: ['9999'] }), profil()).durum, 'uygunDegil');
});
test('ilanda bilgi eksikse asla uygun denmez', () => {
  const s = M.evaluate(tam({ tabanPuan: null }), profil());
  assert.equal(s.durum, 'kontrol');
  assert.ok(s.nedenler.some((n) => n.t === 'eksik' && n.k === 'puan'));
  const bos = M.evaluate({ id: 'x' }, profil());
  assert.equal(bos.durum, 'kontrol');
  assert.ok(bos.eksik >= 4);
});
test('sıralama: uygun, kontrol, uygunDegil', () => {
  const r = M.evaluateAll([tam({ id: 'c', tabanPuan: 99 }), tam({ id: 'b', tabanPuan: null }), tam({ id: 'a' })], profil());
  assert.deepEqual(r.map((x) => x.ilan.id), ['a', 'b', 'c']);
});
test('bölüm eşleşmesi Türkçe karakter ve kısmi ad toleranslı', () => {
  assert.ok(M.departmentMatches('Bilgisayar Programcılığı', ['BİLGİSAYAR PROGRAMCILIĞI Ön Lisans']));
  assert.ok(!M.departmentMatches('Hemşirelik', ['Bilgisayar Programcılığı']));
});

test('metinden alan çıkarma', () => {
  assert.deepEqual(levelsOf('Ön lisans ve lisans mezunu'), ['onlisans', 'lisans']);
  assert.deepEqual(levelsOf('Ortaöğretim mezunu'), ['orta']);
  assert.equal(levelsOf('Lisansüstü'), null);
  assert.equal(pointTypeOf('KPSS P93 puan türü'), 'P93');
  assert.equal(cutoffOf('Taban puan: 72,5 olmalı'), 72.5);
  assert.equal(cutoffOf('Başvuru 05.12.2026'), null);
  assert.equal(deadlineOf('Son başvuru tarihi: 15.12.2026'), '2026-12-15');
  assert.equal(deadlineOf('Yayın 15.12.2026'), null);
  assert.equal(deadlineOf('Son başvuru 31.02.2026'), null);
  assert.equal(kontenjanOf('12 sözleşmeli personel alınacaktır'), 12);
  assert.equal(kontenjanOf('Kontenjan hakkında bilgi'), null);
  assert.equal(kategoriOf('X Üniversitesi personel alımı'), 'universite');
});
test('geçersiz kayıtlar elenir', () => {
  assert.ok(gecersizNeden(normalizeIlan({ baslik: 'Uzun bir ilan başlığı', url: 'https://a.gov.tr/x.xls' }, 'k')));
  assert.ok(gecersizNeden(normalizeIlan({ baslik: 'Uzun bir ilan başlığı' }, 'k')));
  assert.equal(gecersizNeden(normalizeIlan({ baslik: 'Uzun bir ilan başlığı', url: 'https://a.gov.tr/ilan/1' }, 'k')), null);
});
test('bağlantı çıkarma dosya bağlantılarını almaz', () => {
  const l = extractLinks('<a href="/a.pdf">Personel alım ilanı duyurusu</a><a href="/i/1">Personel alım ilanı duyurusu</a>', 'https://x.gov.tr/', { anahtar: /alım/i });
  assert.equal(l.length, 1);
});

const kayit = (o) => normalizeIlan({ baslik: 'Sentetik personel alımı ilanı', url: 'https://x.gov.tr/' + (o.u || '1'), kurum: 'Kurum A', sonBasvuru: '2026-12-30', ...o }, o.kaynak || 'kariyerkapisi');
const simdi = new Date('2026-12-03T09:00:00Z');

test('depo: yeni ilan eklenir, tekrar çekimde mükerrer olmaz, ilk görülme korunur', () => {
  const a = birlestir({ eski: { ilanlar: [], arsiv: [] }, yeni: [kayit({})], basarili: new Set(['kariyerkapisi']), simdi });
  assert.equal(a.ilanlar.length, 1);
  assert.equal(a.istatistik.yeni, 1);
  const b = birlestir({ eski: a, yeni: [kayit({})], basarili: new Set(['kariyerkapisi']), simdi: new Date('2026-12-04T09:00:00Z') });
  assert.equal(b.ilanlar.length, 1);
  assert.equal(b.istatistik.yeni, 0);
  assert.equal(b.ilanlar[0].ilkGorulme, a.ilanlar[0].ilkGorulme);
  assert.notEqual(b.ilanlar[0].sonKontrol, a.ilanlar[0].sonKontrol);
});
test('depo: süresi dolan arşive gider', () => {
  const a = birlestir({ eski: { ilanlar: [], arsiv: [] }, yeni: [kayit({ sonBasvuru: '2026-12-02' })], basarili: new Set(['kariyerkapisi']), simdi });
  assert.equal(a.ilanlar.length, 0);
  assert.equal(a.arsiv[0].arsivNedeni, 'başvuru süresi doldu');
});
test('depo: başarılı kaynakta kaybolan ilan arşive, başarısız kaynakta kalan ilan korunur', () => {
  const a = birlestir({ eski: { ilanlar: [], arsiv: [] }, yeni: [kayit({})], basarili: new Set(['kariyerkapisi']), simdi });
  const kaldi = birlestir({ eski: a, yeni: [], basarili: new Set(), simdi });
  assert.equal(kaldi.ilanlar.length, 1);
  const gitti = birlestir({ eski: a, yeni: [], basarili: new Set(['kariyerkapisi']), simdi });
  assert.equal(gitti.ilanlar.length, 0);
  assert.equal(gitti.arsiv[0].arsivNedeni, 'kaynaktan kaldırıldı');
});
test('depo: kaynaklar arası aynı ilan tek kayıtta birleşir', () => {
  const r = birlestir({ eski: { ilanlar: [], arsiv: [] }, yeni: [kayit({ kaynak: 'iskur', u: '9' }), kayit({ kaynak: 'kamuilan', u: '8' })], basarili: new Set(['iskur', 'kamuilan']), simdi });
  assert.equal(r.ilanlar.length, 1);
  assert.equal(r.ilanlar[0].kaynak, 'kamuilan');
  assert.deepEqual([...r.ilanlar[0].kaynaklar].sort(), ['iskur', 'kamuilan']);
  assert.equal(r.istatistik.mukerrer, 1);
});

// ---- Kaynak ayrıştırıcıları (sentetik şablon, gerçek ilan değildir) ----
import { parseKariyerKapisiDom } from '../scripts/lib/sources.mjs';
import { trDate, decodeHtml } from '../scripts/lib/common.mjs';

const satir = (k, b, t, d, l) => `<div class="row"><div class="col-md-1"><img class="kurum_logolari_icin" src="/UPS/x.png"></div><div class="col-md-3"><span><br><b>${k}</b><br><span>${b}</span><br><br></span></div><div class="col-md-4"><br><span style="color: black;font-weight:600;font-size:14px;">${t}</span></div><div class="col-md-2"><br><span><b>${d}</b><br><b>Perşembe</b></span></div><div class="col-md-2"><br><a href="${l}" class="btn btn-block small">Başvur</a></div></div><hr style="x">`;

test('Kariyer Kapısı satırı: kurum, başlık, tarih ve bağlantı okunur, bilinmeyen alan null kalır', () => {
  const r = parseKariyerKapisiDom(satir('TEST KURUMU', 'Test Birimi', 'Test 5 sözleşmeli personel alınacaktır Ön lisans KPSS P93', '15.12.2026', 'IlanDetay?i=abc'));
  assert.equal(r.length, 1);
  assert.equal(r[0].url, 'https://kariyerkapisi.gov.tr/IlanDetay?i=abc');
  assert.equal(r[0].kurum, 'TEST KURUMU');
  assert.equal(r[0].sonBasvuru, '2026-12-15');
  assert.equal(r[0].kontenjan, 5);
  assert.deepEqual(r[0].ogrenim, ['onlisans']);
  assert.equal(r[0].tabanPuan, null);
});
test('Kariyer Kapısı: başlığı veya bağlantısı olmayan satır atlanır', () => {
  assert.equal(parseKariyerKapisiDom(satir('K', 'B', '', '15.12.2026', 'x')).length, 0);
  assert.equal(parseKariyerKapisiDom('<html>ilan yok</html>').length, 0);
});
test('Türkçe tarih biçimleri ve geçersiz tarih', () => {
  assert.equal(trDate('20 Aralık 2026'), '2026-12-20');
  assert.equal(trDate('03.12.2026'), '2026-12-03');
  assert.equal(trDate('31.02.2026'), null);
  assert.equal(trDate('tarih yok'), null);
});
test('manuel kayıtta öğrenim metni diziye çevrilir', () => {
  assert.deepEqual(normalizeIlan({ baslik: 'Deneme ilan başlığı', url: 'https://x.gov.tr/a', ogrenim: 'lisans' }, 'manuel').ogrenim, ['lisans']);
});

test('İŞKUR sonuç satırı okunur', async () => {
  const { parseIskur } = await import('../scripts/lib/sources.mjs');
  const satir = `<tr style="background-color:#F0F0F0;"> <td align="left" style="width:600px;"> <div><a onclick="PopupJobDetails(&#39;00000000001&#39;,&#39;Kamu&#39;,&#39;0&#39;);return false;" id="x_ctl02_flag_1" style="font-weight:bold;"> Test Pozisyonu</a> &nbsp; </div> <span id="x_ctl02_ctlIsverenDL" style="font-weight:bold;">TEST KURUMU MÜDÜRLÜĞÜ</span> <br /> <span id="x_ctl02_ctlIsverenTurDL">Kamu</span> / <span id="x_ctl02_ctlCalismaPeriyotDL">Daimi</span> / <span id="x_ctl02_ctlCalismaSekliDL">Tam Zamanlı</span> <br /> <strong> <span id="x_ctl02_Label9">3</span></strong> Açık Pozisyon </td><td align="center"> <span id="x_ctl02_ctlCalismaYeriDL" style="font-weight:bold;">İlçe Geneli Başvuru <br> (Çalışma Yeri: TESTİL / TESTİLÇE) </span> </td><td align="right"> <span id="x_ctl02_ctlSonBasvuruTarihi" title="Son Başvuru Tarihi">8.12.2026</span></td></tr>`;
  const r = parseIskur(satir);
  assert.equal(r.length, 1);
  assert.equal(r[0].kontenjan, 3);
  assert.equal(r[0].sonBasvuru, '2026-12-08');
  assert.equal(r[0].il, 'Testil');
  assert.equal(r[0].kadro, 'Test Pozisyonu');
  assert.equal(r[0].ogrenim, undefined);
});

test('Aynı kaynaktaki benzer kayıtlar birleştirilmez', async () => {
  const { birlestir } = await import('../scripts/lib/store.mjs');
  const mk = (id) => ({ id, kaynak: 'iskur', kurum: 'Test Kurumu', baslik: 'Test Kurumu – Aşçı', sonBasvuru: '2099-01-01' });
  const r = birlestir({ eski: { ilanlar: [], arsiv: [] }, yeni: [mk('a'), mk('b')], basarili: new Set(['iskur']) });
  assert.equal(r.ilanlar.length, 2);
  assert.equal(r.istatistik.mukerrer, 0);
});

test('Kariyer Kapısı RSS okunur', async () => {
  const { parseKariyerKapisiRss } = await import('../scripts/lib/sources.mjs');
  const xml = `<rss><channel><item><guid>https://kariyerkapisi.gov.tr/IlanDetay?i=x1</guid><link>https://kariyerkapisi.gov.tr/IlanDetay?i=x1</link><category>Sözleşmeli Personel İlanları</category><title>TEST KURUMU - SÖZLEŞMELİ PERSONEL ALIM İLANI (2026-4)</title><pubDate>Fri, 20 Nov 2026 09:00:00 +0300</pubDate></item></channel></rss>`;
  const r = parseKariyerKapisiRss(xml);
  assert.equal(r.length, 1);
  assert.equal(r[0].yayinTarihi, '2026-11-20');
  assert.equal(r[0].kategori, 'sozlesmeli');
  assert.equal(r[0].kurum, 'Test Kurumu');
  assert.equal(r[0].sonBasvuru, undefined);
});

test('Tarayıcı ayrıştırıcısı metindeki şartları okur', async () => {
  const { createRequire } = await import('node:module');
  const P = createRequire(import.meta.url)('../public/assets/parse.js');
  const m = 'Lisans ve önlisans mezunları; KPSS P3 puan türünden en az 70,5 puan; ikinci unvan için en az 65 puan almış olmak.';
  assert.deepEqual(P.seviyeler(m).sort(), ['lisans', 'onlisans']);
  assert.deepEqual(P.puanTurleri(m), ['P3']);
  assert.equal(P.enDusukTaban(m), 65);
  assert.equal(P.gun('2026-12-25T23:59:00'), '2026-12-25');
  assert.equal(P.bbMetin('[b]Başlık[/b][br]Satır[*]Madde'), 'Başlık\nSatır\n• Madde');
});

test('SBB Kamu İlanları: liste sayfası yıl çıkarımıyla okunur', async () => {
  const { parseKamuIlanSBB } = await import('../scripts/lib/sources.mjs');
  const html = `<img src='./ilan_dosyalar/logolar/1.png#6.12.2026 00:00:00'/><ul id="nav2" class="cbp_tmtimeline "><li><time class='cbp_tmtime'><h4>5</h4><h3> Aralık</h3></time><div class='cbp_tmlabel'>`
    + `<a href='ilanDetay.aspx?kod=abc' class='xx' target='_blank'><div><p class='alt_p1'>ANKARA KALKINMA AJANSI</p><p class='alt_p2'> 2 SüREKLİ İŞÇİ ALACAK<em style='color: #ff3d00' > ( 25 Aralık - 11 Ocak) </em> </p></div></a></div></li></ul>`;
  const r = parseKamuIlanSBB(html);
  assert.equal(r.length, 1);
  assert.equal(r[0].kurum, 'ANKARA KALKINMA AJANSI');
  assert.equal(r[0].url, 'https://kamuilan.sbb.gov.tr/');
  assert.equal(r[0].kontenjan, 2);
  assert.equal(r[0].yayinTarihi, '2026-12-05');
  assert.equal(r[0].baslangicTarihi, '2026-12-25');
  assert.equal(r[0].sonBasvuru, '2027-01-11');
  assert.equal(r[0].kategori, 'isci');
  assert.throws(() => parseKamuIlanSBB('<html></html>'));
});

test('Kamu İlan Takvimi: kart çözümleme ve tutucu eşleştirme', async () => {
  const { parseTakvim } = await import('../scripts/lib/takvim.mjs');
  const { createRequire } = await import('node:module');
  const Ek = createRequire(import.meta.url)('../public/assets/ek.js');
  const kart = `<article class="job-news-card" data-job-id="1"><a class="job-news-card__media" href="/ilanlar/konak-40-beden-iscisi-2026"><div class="job-news-card__badges"><span class="job-location-badge"><i class="bi bi-geo-alt-fill me-1"></i> &#x130;zmir</span></div></a><div class="job-news-card__body"><div class="job-news-card__institution"><i class="bi bi-building me-1"></i><span>&#x130;zmir Konak Belediye Ba&#x15F;kanl&#x131;&#x11F;&#x131;</span></div><h3 class="job-news-card__title"><a href="/ilanlar/konak-40-beden-iscisi-2026">Konak 40 Beden &#x130;&#x15F;&#xE7;isi Al&#x131;m&#x131;</a></h3><div class="job-news-card__tags"><span class="job-meta-tag primary"><i class="bi bi-person-fill me-1"></i> 40 Ki&#x15F;i</span><span class="job-meta-tag"><i class="bi bi-mortarboard-fill me-1"></i> &#x130;lk&#xF6;&#x11F;retim ve Lise</span><span class="job-meta-tag warning"><i class="bi bi-award-fill me-1"></i> KPSS P3</span></div></div><div class="job-news-card__footer"><strong class="deadline-date">7 Aral&#x131;k 2026</strong></div></article>`;
  const k = parseTakvim(kart);
  assert.equal(k.length, 1);
  assert.equal(k[0].kontenjan, 40);
  assert.equal(k[0].sonBasvuru, '2026-12-07');
  assert.equal(k[0].puanTuru, 'P3');
  assert.deepEqual(k[0].ogrenim, ['orta']);
  const ilan = (x) => ({ kurum: 'İzmir Konak Belediyebaşkanlığı', baslik: 'İZMİR KONAK BELEDİYEBAŞKANLIĞI – Beden İşçisi (Genel)', kadro: 'Beden İşçisi (Genel)', kontenjan: 40, sonBasvuru: '2026-12-07', ...x });
  const [a] = Ek.uygula([ilan({ kontenjan: null, il: null })], k);
  assert.equal(a.kontenjan, 40); assert.equal(a.il, 'İzmir'); assert.deepEqual(a.ptMetin, ['P3']); assert.deepEqual(a.ogrenimMetin, ['orta']);
  assert.equal(a.ekKaynak.ad, 'Kamu İlan Takvimi');
  assert.equal(a.ogrenim, undefined, 'metinden gelen bilgi kesin alana yazılmaz');
  // Çelişen tarih: eşleşme yok
  assert.equal(Ek.uygula([ilan({ sonBasvuru: '2026-12-20' })], k)[0].ekKaynak, undefined);
  // İki ilan aynı kayda düşerse belirsizlik: ikisi de kontenjan tutmuyorsa eklenmez
  const iki = Ek.uygula([ilan({ kontenjan: null, baslik: 'X Beden İşçisi' }), ilan({ kontenjan: null, baslik: 'Y Beden İşçisi' })], k);
  assert.equal(iki.filter((x) => x.ekKaynak).length, 0);
});

test('Ek bilgi: birleşik ilan, ayrı SBB ilanlarına kontenjan toplamıyla eşlenir', async () => {
  const { createRequire } = await import('node:module');
  const Ek = createRequire(import.meta.url)('../public/assets/ek.js');
  const k = [{ url: 'u', baslik: 'Et ve Süt Kurumu 4 Engelli ve Eski Hükümlü İşçi Alımı', kurum: 'Et ve Süt Kurumu Genel Müdürlüğü', il: 'Erzincan, Van', kontenjan: 4, ogrenim: ['orta'], ogrenimMetin: 'En az ortaöğretim', kpssGerekmiyor: false, sonBasvuru: '2026-12-07' }];
  const a = (kadro, n) => ({ kurum: 'ET VE SÜT KURUMU GENEL MÜDÜRLÜĞÜ', baslik: 'ET VE SÜT KURUMU – ' + kadro, kadro, kontenjan: n, sonBasvuru: '2026-12-07' });
  const r = Ek.uygula([a('ENGELLİ İŞÇİ', 2), a('ESKİ HüKüMLÜ İŞÇİ', 2)], k);
  assert.equal(r.filter((x) => x.ekKaynak).length, 2);
  assert.deepEqual(r[0].ogrenimMetin, ['orta']);
  // Toplam tutmuyorsa eşlenmez
  assert.equal(Ek.uygula([a('ENGELLİ İŞÇİ', 2), a('ESKİ HüKüMLÜ İŞÇİ', 1)], k).filter((x) => x.ekKaynak).length, 0);
});

test('Ek bilgi: KPSS metninden puan türü çıkarılır, kısmi liste alınmaz', async () => {
  const { createRequire } = await import('node:module');
  const Ek = createRequire(import.meta.url)('../public/assets/ek.js');
  const rec = (kpssMetin) => [{ url: 'u', baslik: 'x', kurum: 'Elazığ İl Özel İdaresi', kontenjan: 3, ogrenim: ['lisans'], kpssMetin, puanTuru: null, sonBasvuru: '2026-12-09' }];
  const ilan = [{ kurum: 'ELAZIĞ İL ÖZEL İDARESİ', baslik: 'ELAZIĞ İL ÖZEL İDARESİ – 3 SÖZLEŞMELİ PERSONEL', kadro: 'SÖZLEŞMELİ PERSONEL', kontenjan: 3, sonBasvuru: '2026-12-09' }];
  assert.deepEqual(Ek.uygula(ilan, rec('P3'))[0].ptMetin, ['P3']);
  assert.deepEqual(Ek.uygula(ilan, rec('KPSS P3 / P93 / P94'))[0].ptMetin, ['P3', 'P93', 'P94']);
  assert.equal(Ek.uygula(ilan, rec('P1,2,3,4,14 vs.'))[0].ptMetin, undefined);
});

test('Ek bilgi: üst kurum ilanı alt birim kaydına eşlenmez', async () => {
  const { createRequire } = await import('node:module');
  const Ek = createRequire(import.meta.url)('../public/assets/ek.js');
  const kayit = [{ url: 'u', baslik: 'Doğa Koruma ve Millî Parklar 86 Orman Muhafaza Memuru Alımı', kurum: 'Tarım ve Orman Bakanlığı Doğa Koruma ve Millî Parklar Genel Müdürlüğü (DKMP)', kontenjan: 86, ogrenim: ['onlisans'], kpssMetin: 'KPSS P93', sonBasvuru: '2026-12-13' }];
  const ilan = [{ kaynak: 'kariyerkapisi', kurum: 'Tarım ve Orman Bakanlığı', baslik: 'TARIM VE ORMAN BAKANLIĞI - TARIM VE ORMAN UZMAN YARDIMCILIĞI YARIŞMA SINAV İLANI' }];
  assert.equal(Ek.uygula(ilan, kayit)[0].ekKaynak, undefined);
});

test('Takvim: yalnızca KPSS puanlı, listede karşılığı olmayan açık ilan eklenir', () => {
  const Ek = createRequire(import.meta.url)('../public/assets/ek.js');
  const ilanlar = [
    { kurum: 'BERGAMA BELEDİYE BAŞKANLIĞI', baslik: 'BERGAMA BELEDİYE BAŞKANLIĞI – 4 MEMUR ALACAK', kadro: 'MEMUR', kontenjan: 4 },
    { kurum: 'Avrupa Birliği Başkanlığı', baslik: 'AVRUPA BİRLİĞİ BAŞKANLIĞI – 5 SÖZLEŞMELİ DESTEK PERSONELİ (ŞOFÖR)', kadro: 'ŞOFÖR', kontenjan: 5 },
  ];
  const k = (baslik, kurum, kontenjan, kpssMetin, extra = {}) => ({ url: 'https://x.test/ilanlar/' + encodeURIComponent(baslik), baslik, kurum, il: 'Ankara', kontenjan, ogrenim: ['orta'], ogrenimMetin: 'Lise', kpssMetin, sonBasvuru: '2027-01-20', ...extra });
  const sonuc = Ek.yeniler(ilanlar, [
    k('Adli Tıp Kurumu 1 İnfaz ve Koruma Memuru Alımı', 'Adli Tıp Kurumu Başkanlığı', 1, 'KPSS P94'),
    k('İzmir Bergama Belediyesi 4 Memur Alımı', 'İzmir Bergama Belediye Başkanlığı', 4, 'P3'),
    k('Dışişleri Bakanlığı 5 Şoför Alımı', 'Dışişleri Bakanlığı Avrupa Birliği Başkanlığı', 5, 'P94'),
    k('Akdeniz Üniversitesi 20 Öğretim Üyesi Alımı', 'AKDENİZ ÜNİVERSİTESİ', 20, null),
    k('THY Engelli Personel Alımı', 'Türk Hava Yolları A.O.', null, 'KPSS şartı yok', { kpssGerekmiyor: true }),
    k('Eski Kayıt Alımı', 'BAŞKA KURUM', 3, 'P94', { sonBasvuru: '2026-01-01' }),
  ], { ad: 'Kamu İlan Takvimi' }, '2026-12-11');
  assert.equal(sonuc.length, 1);
  assert.equal(sonuc[0].kurum, 'Adli Tıp Kurumu Başkanlığı');
  assert.equal(sonuc[0].kaynak, 'takvim');
  assert.deepEqual(sonuc[0].ptMetin, ['P94']);
});
