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
    p.fetchedAt = Date.now();
    return p;
  }

  // ---- UI ----
  const conv = thb => {
    const a = [];
    if (rates.tryPerThb > 0) a.push('≈ ' + fmt(thb * rates.tryPerThb) + ' ₺');
    if (rates.usdPerThb > 0) a.push('$' + fmt(thb * rates.usdPerThb));
    return a.join(' · ');
  };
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

    $('pay').innerHTML = (data.payouts || []).map(p =>
      `<div><b>${esc(p.document || p.start)}</b><span class="r">฿ ${esc(p.payment)}</span><span>${esc(p.start)} – ${esc(p.end)}</span><span style="text-align:end">${esc(p.sent ? 'Gönderim ' + p.sent : '')}</span></div>`
    ).join('') || '<p class="hint">Henüz ödeme raporu yok. Ay kapanınca burada görünür.</p>';

    $('rTry').value = rates.tryPerThb || '';
    $('rUsd').value = rates.usdPerThb || '';
    $('note').textContent = 'Yıllık net, bu ayki brüt/net oranından (%' + Math.round(share * 100) + ') hesaplanan tahmindir; kesin tutarlar ödeme raporlarındadır.';
  }

  async function refresh() {
    busy(true);
    try {
      data = await pull();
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
      await refresh();
    } catch (err) {
      $('lerr').textContent = 'Bağlantı hatası: ' + err.message;
    } finally { busy(false); }
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.y) { selYear = b.dataset.y; render(); }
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
