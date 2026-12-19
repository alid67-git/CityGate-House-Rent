(function () {
  const BASE = 'https://clubmiracle.asia';
  const AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const AYU = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const EN = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  const $ = id => document.getElementById(id);
  const fmt = n => Math.round(n || 0).toLocaleString('tr-TR');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

  // ---- storage (Capacitor Preferences on device, localStorage in a browser) ----
  const Pref = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Preferences;
  const store = {
    async get(k) {
      try { if (Pref) return (await Pref.get({ key: k })).value; return localStorage.getItem(k); } catch (e) { return null; }
    },
    async set(k, v) {
      try { if (Pref) await Pref.set({ key: k, value: v }); else localStorage.setItem(k, v); } catch (e) {}
    },
    async del(k) {
      try { if (Pref) await Pref.remove({ key: k }); else localStorage.removeItem(k); } catch (e) {}
    }
  };

  let data = null, rates = { tryPerThb: 0, usdPerThb: 0 }, selYear = null, creds = null;

  // ---- portal access (native HTTP through CapacitorHttp, so no CORS) ----
  async function get(path) {
    const r = await fetch(BASE + path, { method: 'GET', credentials: 'include' });
    return r.text();
  }
  async function login(u, p) {
    const page = await get('/VM/Owner');
    if (!CM.isLoginPage(page)) return true; // session still valid
    const { action, fields } = CM.loginFields(page);
    const body = new URLSearchParams({ ...fields, username: u, password: p }).toString();
    const r = await fetch(BASE + action, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
    });
    const html = await r.text();
    if (!CM.isLoginPage(html)) return true;
    const check = await get('/VM/external-user/property/list');
    return !CM.isLoginPage(check);
  }
  let diag = {};
  async function pullCalendar() {
    const page = await get('/VM/external-user/bookings');
    const cfg = CM.calendarConfig(page);
    diag.calendar = { url: cfg.url, keys: Object.keys(cfg.fields), rangeKey: cfg.rangeKey, found: cfg.found, snippet: cfg.snippet };
    const now = new Date();
    const months = [0, 1, 2].map(k => { const d = new Date(now.getFullYear(), now.getMonth() + k, 1); return [d.getFullYear(), d.getMonth() + 1]; });
    let days = [];
    for (const [y, m] of months) {
      const f = { ...cfg.fields };
      if (cfg.rangeKey) f[cfg.rangeKey] = CM.monthRange(y, m);
      const r = await fetch(BASE + cfg.url, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': cfg.token },
        body: new URLSearchParams(f).toString()
      });
      const text = await r.text();
      const parsed = CM.parseCalendar(text, y, m);
      if (!parsed.length) diag.calendar['raw_' + y + '_' + m] = text.slice(0, 1500);
      days = days.concat(parsed.length ? parsed : []);
    }
    return { days, stays: CM.staysFrom(days) };
  }

  async function pull() {
    let perf = await get('/VM/external-user/performance');
    if (CM.isLoginPage(perf)) {
      if (!creds) throw new Error('SESSION');
      if (!(await login(creds.u, creds.p))) throw new Error('LOGIN');
      perf = await get('/VM/external-user/performance');
    }
    const pay = await get('/VM/external-user/payment-report-v2');
    const p = CM.parsePerformance(perf);
    p.payouts = CM.parsePayouts(pay);
    try { Object.assign(p, await pullCalendar()); p.calendarOk = p.days.length > 0; }
    catch (e) { p.days = []; p.stays = []; p.calendarOk = false; diag.calendarError = e.message; }
    p.fetchedAt = Date.now();
    return p;
  }

  // ---- notifications ----
  const LN = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
  let notifId = Math.floor(Date.now() / 1000) % 100000;
  async function notify(title, body) {
    if (!LN) return;
    try { await LN.schedule({ notifications: [{ id: ++notifId, title, body }] }); } catch (e) {}
  }
  async function compareAndNotify(prev, next) {
    if (!prev) return;
    const oldStays = new Set((prev.stays || []).map(s => s.checkin));
    if (prev.calendarOk && next.calendarOk) for (const s of next.stays || []) {
      if (!oldStays.has(s.checkin) && !s.fromBefore) await notify('Yeni rezervasyon', `${trDate(s.checkin)} giriş · ${s.nights} gece · ฿${fmt(s.total)}`);
    }
    const oldPay = new Set((prev.payouts || []).map(p => p.document + p.start));
    if (prev.payouts) for (const p of next.payouts || []) {
      if (!oldPay.has(p.document + p.start)) await notify('Yeni ödeme raporu', `${p.document || p.start} · ฿${p.payment}`);
    }
  }

  // ---- PDF reports ----
  async function openReport(href) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    const url = /^https?:/i.test(href) ? href : BASE + (href.startsWith('/') ? href : '/VM/' + href);
    if (!P || !P.CapacitorHttp || !P.Filesystem) { window.open(url, '_blank'); return; }
    busy(true);
    try {
      const r = await P.CapacitorHttp.request({ url, method: 'GET', responseType: 'blob' });
      const name = 'rapor-' + Date.now() + '.pdf';
      const w = await P.Filesystem.writeFile({ path: name, data: r.data, directory: 'CACHE' });
      if (P.FileOpener) await P.FileOpener.open({ filePath: w.uri, contentType: 'application/pdf' });
      else if (P.Share) await P.Share.share({ title: 'Ödeme raporu', url: w.uri });
    } catch (e) {
      $('note').textContent = 'Rapor açılamadı: ' + e.message;
    } finally { busy(false); }
  }

  // ---- UI ----
  const conv = thb => {
    const a = [];
    if (rates.tryPerThb > 0) a.push('≈ ' + fmt(thb * rates.tryPerThb) + ' ₺');
    if (rates.usdPerThb > 0) a.push('$' + fmt(thb * rates.usdPerThb));
    return a.join(' · ');
  };
  const trDate = iso => { const [y, m, d] = iso.split('-').map(Number); return d + ' ' + AY[m - 1] + (y !== new Date().getFullYear() ? ' ' + y : ''); };
  const monthLabel = l => {
    const m = /^([A-Za-z]{3})-(\d{2})$/.exec(l);
    return m && EN[m[1]] != null ? AYU[EN[m[1]]] + ' 20' + m[2] : (l === 'Till Year End' ? 'Yıl sonuna kadar' : l);
  };

  function show(which) {
    $('login').classList.toggle('hide', which !== 'login');
    $('app').classList.toggle('hide', which !== 'app');
  }
  function busy(on) { $('loading').classList.toggle('hide', !on); }

  function render() {
    if (!data) return;
    const o = data.outlook || [];
    const cur = o[0] || { label: '', nights: 0, occupancy: 0, revenue: 0, net: 0 };
    const share = cur.revenue > 0 && cur.net > 0 ? cur.net / cur.revenue : 0.7;
    $('curLbl').textContent = (monthLabel(cur.label) || 'Bu ay') + ' · sana kalan';
    $('curNet').textContent = '฿ ' + fmt(cur.net);
    $('curConv').textContent = conv(cur.net);
    $('kNights').textContent = cur.nights;
    $('kOcc').textContent = '%' + Math.round(cur.occupancy);
    $('kRev').textContent = fmt(cur.revenue);
    $('occBar').style.width = Math.min(100, cur.occupancy) + '%';
    $('upd').textContent = 'Son güncelleme: ' + new Date(data.fetchedAt).toLocaleString('tr-TR') + (data.property ? ' · ' + data.property : '');

    $('outlook').innerHTML = o.slice(1).map(x =>
      `<div><h3>${esc(monthLabel(x.label))}</h3><b>฿ ${fmt(x.net)}</b><span>${x.nights} gece · %${Math.round(x.occupancy)}</span><span>brüt ฿${fmt(x.revenue)}</span><span>${esc(conv(x.net))}</span></div>`
    ).join('') || '<p class="hint">Veri yok.</p>';

    const years = Object.keys(data.revenue || {}).sort().reverse();
    const now = new Date();
    if (!selYear || !years.includes(selYear)) selYear = years.includes(String(now.getFullYear())) ? String(now.getFullYear()) : years[0];
    $('ytabs').innerHTML = years.map(y => `<button data-y="${esc(y)}" aria-pressed="${y === selYear}">${esc(y)}</button>`).join('');
    const yr = (data.revenue || {})[selYear] || { months: [], year: 0 };
    const rev = yr.year || yr.months.reduce((s, v) => s + v, 0);
    const net = rev * share;
    const adr = ((data.adr || {})[selYear] || {}).year || 0;
    $('yrTitle').textContent = (selYear || '') + ' özeti';
    $('yNet').textContent = '฿ ' + fmt(net);
    $('yRev').textContent = '฿ ' + fmt(rev);
    $('yFee').textContent = '฿ ' + fmt(rev - net) + ' (%' + Math.round((1 - share) * 100) + ')';
    $('yAdr').textContent = adr ? fmt(adr) : '—';

    const mx = Math.max(1, ...yr.months);
    $('bars').innerHTML = yr.months.map((v, i) =>
      `<div class="bar${String(now.getFullYear()) === selYear && i === now.getMonth() ? ' cur' : ''}"><span class="m">${AY[i]}</span><div class="t"><i style="width:${v / mx * 100}%"></i></div><span class="v">฿${fmt(v)}</span></div>`
    ).join('') || '<p class="hint">Veri yok.</p>';

    $('pay').innerHTML = (data.payouts || []).map((p, i) =>
      `<div><b>${esc(p.document || p.start)}</b><span class="r">฿ ${esc(p.payment)}</span><span>${esc(p.start)} – ${esc(p.end)}</span><span style="text-align:end">${esc(p.sent ? 'Gönderim ' + p.sent : '')}</span>${(p.links || []).length ? `<button class="ghost pdf" data-pdf="${i}">PDF raporu aç</button>` : ''}</div>`
    ).join('') || '<p class="hint">Henüz ödeme raporu yok. Ay kapanınca burada görünür.</p>';

    const today = new Date(); const tIso = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    const stays = (data.stays || []).filter(s => !s.checkout || s.checkout >= tIso);
    $('stays').innerHTML = stays.map(s => {
      const now = s.checkin <= tIso && (!s.checkout || s.checkout > tIso);
      return `<div class="${now ? 'now' : ''}"><b>${esc(trDate(s.checkin))} → ${s.checkout ? esc(trDate(s.checkout)) : 'devam ediyor'}</b><span class="r">฿ ${fmt(s.total)}</span><span>${s.nights} gece${s.fromBefore ? ' (önceki aydan)' : ''}${now ? ' · şu an misafir var' : ''}</span><span style="text-align:end">${s.nights ? '฿' + fmt(s.total / s.nights) + '/gece' : ''}</span></div>`;
    }).join('') || `<p class="hint">${data.calendarOk === false ? 'Takvim okunamadı. Ayarlardaki "Tanı bilgisini kopyala" ile bana gönder.' : 'Önümüzdeki 3 ayda rezervasyon görünmüyor.'}</p>`;
    const dayList = data.days || [];
    $('strip').innerHTML = dayList.filter(x => x.date >= tIso).slice(0, 60).map(x => `<i class="${x.status ? (/out/i.test(x.status) ? 'o' : 'b') : ''}${x.date === tIso ? ' t' : ''}" title="${esc(x.date + ' ' + x.status)}"></i>`).join('');

    $('rTry').value = rates.tryPerThb || '';
    $('rUsd').value = rates.usdPerThb || '';
    $('note').textContent = 'Yıllık net, bu ayki brüt/net oranından (%' + Math.round(share * 100) + ') hesaplanan tahmindir; kesin tutarlar ödeme raporlarındadır.';
  }

  async function refresh() {
    busy(true);
    try {
      const prev = data;
      data = await pull();
      await compareAndNotify(prev, data);
      await store.set('cache', JSON.stringify(data));
      render();
      show('app');
    } catch (e) {
      if (e.message === 'SESSION' || e.message === 'LOGIN') {
        show('login');
        $('lerr').textContent = e.message === 'LOGIN' ? 'Giriş başarısız. Kullanıcı adı veya şifreyi kontrol et.' : 'Oturum süresi doldu, tekrar giriş yap.';
      } else {
        $('note').textContent = 'Portala ulaşılamadı (' + e.message + '). Son kayıtlı veriler gösteriliyor.';
      }
    } finally { busy(false); }
  }

  $('lf').addEventListener('submit', async e => {
    e.preventDefault();
    $('lerr').textContent = '';
    if (!isNative) { $('lerr').textContent = 'Bu uygulama telefona kurulu sürümde çalışır (tarayıcı portala bağlanamaz).'; return; }
    const u = $('u').value.trim(), p = $('p').value;
    busy(true);
    try {
      const ok = await login(u, p);
      if (!ok) { $('lerr').textContent = 'Giriş başarısız. Kullanıcı adı veya şifreyi kontrol et.'; return; }
      creds = { u, p };
      await store.set('user', u);
      if ($('rem').checked) await store.set('pass', p); else await store.del('pass');
      $('p').value = '';
      if (LN) { try { await LN.requestPermissions(); } catch (e) {} }
      await refresh();
    } catch (err) {
      $('lerr').textContent = 'Bağlantı hatası: ' + err.message;
    } finally { busy(false); }
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.y) { selYear = b.dataset.y; render(); }
    if (b.dataset.pdf) { const p = (data.payouts || [])[+b.dataset.pdf]; if (p && p.links[0]) openReport(p.links[0]); }
  });
  $('refresh').onclick = refresh;
  $('logout').onclick = async () => {
    try { await get('/VM/external-user/logout'); } catch (e) {}
    creds = null; data = null;
    await store.del('pass'); await store.del('cache');
    show('login');
  };
  const saveRates = async () => {
    rates = { tryPerThb: +$('rTry').value || 0, usdPerThb: +$('rUsd').value || 0 };
    await store.set('rates', JSON.stringify(rates));
    render();
  };
  $('rTry').addEventListener('change', saveRates);
  $('rUsd').addEventListener('change', saveRates);

  $('diag').onclick = async () => {
    const info = JSON.stringify({ v: 2, at: new Date().toISOString(), outlook: (data || {}).outlook, stays: ((data || {}).stays || []).length, days: ((data || {}).days || []).filter(d => d.status).length, payouts: ((data || {}).payouts || []).map(p => ({ doc: p.document, links: p.links })), diag }, null, 1);
    try { await navigator.clipboard.writeText(info); $('diagMsg').textContent = 'Kopyalandı. Claude sohbetine yapıştır.'; }
    catch (e) { $('diagOut').value = info; $('diagOut').classList.remove('hide'); $('diagMsg').textContent = 'Kutudaki metni seçip kopyala.'; }
  };
  const AppP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (AppP) AppP.addListener('appStateChange', st => {
    if (st.isActive && creds && (!data || Date.now() - data.fetchedAt > 10 * 60 * 1000)) refresh();
  });

  (async function boot() {
    try { rates = { ...rates, ...JSON.parse((await store.get('rates')) || '{}') }; } catch (e) {}
    const u = await store.get('user'), p = await store.get('pass');
    if (u) $('u').value = u;
    if (u && p) { creds = { u, p }; $('rem').checked = true; }
    try { data = JSON.parse((await store.get('cache')) || 'null'); } catch (e) { data = null; }
    if (data) { render(); show('app'); }
    if (creds && isNative) refresh();
  })();
})();
