// ==UserScript==
// @name         KPSS Ataman - SBB ilanlarını yükle
// @namespace    https://kpssataman.vercel.app
// @version      1.0
// @description  SBB Kamu İlanları sayfasını açtığınızda, günde bir kez sayfanın kaynağını KPSS Ataman deposuna yükler.
// @match        https://kamuilan.sbb.gov.tr/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      api.github.com
// ==/UserScript==
(function () {
  'use strict';
  const DEPO = 'slippage7/kpssataman';
  const DOSYA = 'yerel/kamuilan.html';
  const bugun = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

  function bildir(metin, hata) {
    const d = document.createElement('div');
    d.textContent = 'KPSS Ataman: ' + metin;
    d.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:320px;padding:12px 16px;border-radius:10px;font:14px/1.4 system-ui,sans-serif;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.3);background:' + (hata ? '#b3261e' : '#1b7f4b');
    document.body.appendChild(d);
    setTimeout(() => d.remove(), hata ? 15000 : 6000);
  }
  const gh = (yontem, yol, govde, token) => new Promise((coz, red) => {
    GM_xmlhttpRequest({
      method: yontem, url: 'https://api.github.com/repos/' + DEPO + '/contents/' + yol,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      data: govde ? JSON.stringify(govde) : undefined,
      onload: (r) => (r.status >= 200 && r.status < 300 ? coz(JSON.parse(r.responseText || '{}')) : red(new Error('GitHub ' + r.status + (r.status === 404 ? ' (yeni dosya)' : '')))),
      onerror: () => red(new Error('Bağlantı kurulamadı')),
    });
  });

  async function calistir() {
    if (GM_getValue('sonYukleme', '') === bugun) return;
    let token = GM_getValue('token', '');
    if (!token) {
      token = (prompt('KPSS Ataman: GitHub anahtarınızı (token) yapıştırın. Yalnızca bu tarayıcıda saklanır.') || '').trim();
      if (!token) return;
      GM_setValue('token', token);
    }
    // Sayfanın özgün kaynağı alınır (tarayıcının değiştirdiği hâli değil).
    const kaynak = await (await fetch(location.origin + '/', { credentials: 'same-origin', cache: 'no-store' })).text();
    const sayi = (kaynak.match(/ilanDetay\.aspx\?kod=/g) || []).length;
    if (!/cbp_tmtimeline/.test(kaynak) || sayi < 20) { bildir('Sayfada ilan listesi bulunamadı, yükleme yapılmadı.', true); return; }

    let sha;
    try { sha = (await gh('GET', DOSYA, null, token)).sha; } catch (e) { if (!/404/.test(e.message)) throw e; }
    await gh('PUT', DOSYA, {
      message: 'SBB sayfası güncellendi (' + bugun + ')',
      content: btoa(unescape(encodeURIComponent(kaynak))), sha, branch: 'main',
    }, token);
    GM_setValue('sonYukleme', bugun);
    bildir('SBB ilanları yüklendi (' + sayi + ' kayıt). Site birkaç dakika içinde güncellenir.');
  }
  calistir().catch((e) => {
    if (/401|403/.test(e.message)) { GM_setValue('token', ''); bildir('Anahtar geçersiz veya izni yok. Sayfayı yenileyip yeni anahtar girin.', true); }
    else bildir('Yükleme başarısız: ' + e.message, true);
  });
})();
