(function () {
  const BASE = 'https://clubmiracle.asia';
  const EN = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  const $ = id => document.getElementById(id);
  let lang = 'tr';
  const t = key => I18N.t(lang, key);
  const AY = () => I18N.months(lang);
  const AYU = () => I18N.monthsLong(lang);
  const loc = () => I18N.locale(lang);
  const fmt = n => Math.round(n || 0).toLocaleString(loc());
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const RELEASES = 'https://api.github.com/repos/alid67-git/CityGate-House-Rent/releases/latest';
  const RELEASE_LIST = 'https://api.github.com/repos/alid67-git/CityGate-House-Rent/releases?per_page=15';
  const ROLLING = 'https://api.github.com/repos/alid67-git/CityGate-House-Rent/releases/tags/android-latest';
  const APK_URL = 'https://github.com/alid67-git/CityGate-House-Rent/releases/download/android-latest/CitygateP111.apk';
  const GH_HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'CitygateP111' };
  let localVersion = '0.0.0', pendingUpdate = null;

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

  let data = null, selYear = null, creds = null, sessionNotice = '';
  let ledgers = LEDGER.mergeLedgers(null), ledgerYear = 2026, ledger = ledgers[2026], ledgerFormYear = null, cal = null, selDay = null, openLed = null;
  let history = [], pdfSaved = {}, backupMeta = null, histYear = null;
  let moduleLayout = LAYOUT.normalize(null);
  let checksOn = true, lastCheckSlot = 0, checkTimer = null, refreshing = false;

  function deviceOffline() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }
  function showBackup(msg, offline, login) {
    const el = $('bak');
    if (!el) return;
    if (!msg) {
      el.classList.add('hide');
      $('bakMsg').textContent = '';
      $('bakLogin').classList.add('hide');
      return;
    }
    $('bakMsg').textContent = msg;
    $('bakLogin').classList.toggle('hide', !login);
    el.classList.toggle('offline', !!offline);
    el.classList.remove('hide');
  }
  function showSession(msg) {
    sessionNotice = msg;
    showBackup(msg, true, true);
  }
  function clearSession() {
    sessionNotice = '';
    showBackup();
  }
  async function saveBackup(next) {
    backupMeta = BACKUP.snapshotMeta(next);
    await store.set('cache', JSON.stringify(next));
    await store.set('backupMeta', JSON.stringify(backupMeta));
    await store.set('history', JSON.stringify(history));
    await store.set('pdfSaved', JSON.stringify(pdfSaved));
  }
  const pad = n => String(n).padStart(2, '0');
  const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const fmt2 = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
  function mergeDays(base, extra) {
    const map = {};
    base.concat(extra).forEach(d => { if (d && d.date) map[d.date] = d; });
    return Object.keys(map).sort().map(k => map[k]);
  }

  async function calendarPost(cfg, fields) {
    const body = { ...fields };
    if (cfg.token) body._csrfToken = cfg.token;
    const r = await fetch(BASE + cfg.url, {
      method: 'POST', credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': cfg.token || ''
      },
      body: new URLSearchParams(body).toString()
    });
    return { status: r.status, text: await r.text() };
  }

  function calendarFields(cfg, villa, attempt) {
    const f = {};
    f.villa_id = villa || cfg.fields.villa_id || '';
    f[cfg.monthKey || 'month'] = attempt.month;
    f[cfg.yearKey || 'year'] = attempt.year;
    f[cfg.rangeKey || 'date_range'] = attempt.date_range;
    return f;
  }

  function readCalendarDays(text, y, m) {
    const start = `${y}-${pad(m)}-01`;
    let parsed = CM.parseBookingJson(text, (data && data.property) || '');
    if (!parsed.length) parsed = CM.parseOwnerCalendar(text, start);
    if (!parsed.length) parsed = CM.parseCalendar(text, y, m, null, start);
    return parsed;
  }

  async function portalPost(path, fields, token) {
    const body = { ...fields };
    if (token) body._csrfToken = token;
    const r = await fetch(BASE + path, {
      method: 'POST', credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': token || ''
      },
      body: new URLSearchParams(body).toString()
    });
    return r.text();
  }

  async function resolveVilla(page, perfHtml, cfg, property) {
    const perfId = CM.usableVillaId((CM.parsePerformance(perfHtml || '') || {}).propertyId);
    let villa = CM.usableVillaId(cfg.villaId) || CM.usableVillaId(cfg.fields.villa_id) || CM.villaIdFrom(page, null, property) || perfId || CM.villaIdFrom(perfHtml || '', null, property);
    if (!villa) villa = CM.villaIdFrom(await get('/VM/external-user/property/list'), null, property);
    if (!villa) {
      try {
        const listed = await portalPost('/VM/common/getBusinessUnitVilla', { business_unit: cfg.fields.business_unit || '' }, cfg.token);
        villa = CM.villaIdFromPayload(listed, property);
      } catch (e) {}
    }
    return villa || '';
  }

  async function pullCalendar(perfHtml) {
    const page = await get('/VM/external-user/bookings');
    const cfg = CM.calendarConfig(page);
    const property = (data && data.property) || CM.parsePerformance(perfHtml || '').property || '';
    const villa = await resolveVilla(page, perfHtml, cfg, property);
    const pageRange = cfg.rangeKey ? cfg.fields[cfg.rangeKey] : '';
    diag.calendar = {
      url: cfg.url, keys: ['villa_id', cfg.monthKey || 'month', cfg.yearKey || 'year', cfg.rangeKey || 'date_range'],
      rangeKey: cfg.rangeKey, monthKey: cfg.monthKey, yearKey: cfg.yearKey, found: cfg.found,
      token: cfg.token ? cfg.token.length : 0, villa: villa || '', property, pageRange, hint: cfg.hint || '', snippet: cfg.snippet
    };
    const now0 = new Date();
    const pageStart = CM.rangeStartIso(pageRange) || `${now0.getFullYear()}-${pad(now0.getMonth() + 1)}-01`;
    let days = CM.parseOwnerCalendar(page, pageStart);
    if (!days.length) diag.calendar.pageHasTable = /owner-calendar/i.test(page);
    const now = new Date();
    const months = [];
    for (let k = -1; k <= 6; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() + k, 1);
      months.push([d.getFullYear(), d.getMonth() + 1]);
    }
    let locked = null;
    for (const [y, m] of months) {
      const attempts = locked ? [locked(y, m)] : CM.calendarAttempts(y, m);
      let parsed = [];
      let last = null;
      for (const attempt of attempts) {
        const res = await calendarPost(cfg, calendarFields(cfg, villa, attempt));
        last = { attempt: attempt.label, status: res.status, text: res.text };
        const prefix = `${y}-${pad(m)}-`;
        parsed = readCalendarDays(res.text, y, m).filter(day => String(day.date || '').startsWith(prefix));
        if (parsed.length) {
          if (!locked) locked = (yy, mm) => CM.calendarAttempts(yy, mm).find(a => a.label === attempt.label) || CM.calendarAttempts(yy, mm)[0];
          diag.calendar.via = attempt.label;
          break;
        }
        if (CM.bookingJsonOk(res.text) && !diag.calendar.jsonSample) diag.calendar.jsonSample = res.text.replace(/\s+/g, ' ').slice(0, 700);
      }
      if (parsed.length && !parsed.some(day => day.status) && last) {
        if (!diag.calendar.jsonSample) diag.calendar.jsonSample = last.text.replace(/\s+/g, ' ').slice(0, 700);
        diag.calendar.availability = CM.bookingAvailabilities(last.text);
      }
      if (parsed.length) days = mergeDays(days, parsed);
      else if (last) diag.calendar['raw_' + y + '_' + m] = { status: last.status, via: last.attempt, error: CM.portalError(last.text), sample: last.text.replace(/\s+/g, ' ').slice(0, 400) };
    }
    days.sort((a, b) => a.date < b.date ? -1 : 1);
    const prefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-`;
    diag.calendar.month = days.filter(day => day.date.startsWith(prefix)).map(day => [day.date.slice(8), day.status || '', day.price || 0, day.availability || '']);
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
    data = data || {};
    data.property = p.property;
    p.payouts = CM.parsePayoutPayload(pay);
    if (!p.payouts.length) {
      let blob = pay;
      const srcs = [...pay.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]);
      for (const src of srcs) {
        const path = src.startsWith('http') ? src.replace(/^https?:\/\/[^/]+/i, '') : (src.startsWith('/') ? src : '/VM/' + src.replace(/^(\.\/)+/, ''));
        if (!/^\/VM\/[A-Za-z0-9_./?-]+\.js(?:\?|$)/.test(path) || /datatables|jquery|bootstrap|moment|select2|popper/i.test(path)) continue;
        try { blob += '\n' + await get(path); } catch (e) {}
      }
      const info = CM.payoutDiag(blob);
      const token = CM.calendarConfig(pay).token;
      const tableUrl = info.tableUrl || CM.payoutTableUrl(blob);
      const tryUrls = [tableUrl].concat(info.urls || []).filter(Boolean);
      for (const raw of tryUrls) {
        const path = raw.startsWith('http') ? raw.replace(/^https?:\/\/[^/]+/i, '') : (raw.startsWith('/') ? raw : '/VM/' + raw.replace(/^(\.\/)+/, ''));
        if (!/^\/VM\/[A-Za-z0-9_./?-]+$/.test(path) || /payment-report-v2\/?$/.test(path) || /getBusinessUnitVilla/.test(path)) continue;
        if (raw !== tableUrl && !/payment|payout|report/i.test(path)) continue;
        try {
          let extra = await get(path + (path.includes('?') ? '&' : '?') + 'draw=1&start=0&length=100');
          let rows = CM.parsePayoutPayload(extra);
          if (!rows.length) {
            extra = await portalPost(path, { draw: '1', start: '0', length: '100' }, token);
            rows = CM.parsePayoutPayload(extra);
          }
          if (rows.length) { p.payouts = rows; break; }
        } catch (e) {}
      }
      if (!p.payouts.length) diag.payouts = info;
    }
    try { Object.assign(p, await pullCalendar(perf)); p.calendarOk = p.days.length > 0; }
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
    const events = BACKUP.diffStays(prev, next);
    if (events.length) {
      history = BACKUP.dedupeHistory(BACKUP.mergeHistory(history, events, 500));
      histYear = BACKUP.historyYears(history)[0] || histYear;
      await store.set('history', JSON.stringify(history));
      for (const ev of events) {
        const s = ev.stay || {};
        if (ev.type === 'new') await notify(t('newStayNotice'), `${trDate(s.checkin)} ${t('checkinWord')} · ${s.nights} ${t('nightsWord')} · ฿${fmt(s.total)}`);
        if (ev.type === 'removed') await notify(t('removedStayNotice'), `${trDate(s.checkin)}${s.checkout ? ' → ' + trDate(s.checkout) : ''} · ${s.nights} ${t('nightsWord')} · ฿${fmt(s.total)}`);
        if (ev.type === 'changed') await notify(t('changedStayNotice'), `${trDate(s.checkin)}${s.checkout ? ' → ' + trDate(s.checkout) : ''} · ${s.nights} ${t('nightsWord')} · ฿${fmt(s.total)}`);
      }
    }
    const oldPay = new Set((prev.payouts || []).map(p => p.document + p.start));
    if (prev.payouts) for (const p of next.payouts || []) {
      if (!oldPay.has(p.document + p.start)) await notify(t('newPayoutNotice'), `${p.document || p.start} · ฿${p.payment}`);
    }
  }

  // ---- PDF reports ----
  async function openStoredPdf(key) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (!P || !P.Filesystem || !key) return false;
    try {
      const uri = await P.Filesystem.getUri({ path: 'reports/' + key + '.pdf', directory: 'DATA' });
      if (P.FileOpener) await P.FileOpener.open({ filePath: uri.uri, contentType: 'application/pdf' });
      else if (P.Share) await P.Share.share({ title: t('payoutReport'), url: uri.uri });
      return true;
    } catch (e) { return false; }
  }
  async function savePdf(key, base64) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (!P || !P.Filesystem || !key || !base64) return false;
    await P.Filesystem.writeFile({ path: 'reports/' + key + '.pdf', data: base64, directory: 'DATA', recursive: true });
    pdfSaved[key] = Date.now();
    await store.set('pdfSaved', JSON.stringify(pdfSaved));
    return true;
  }
  async function downloadPdf(url) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    const r = await P.CapacitorHttp.request({ url, method: 'GET', responseType: 'blob' });
    return r && r.data;
  }
  async function prefetchReports(payouts) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (!P || !P.CapacitorHttp || !P.Filesystem || deviceOffline()) return;
    for (const p of payouts || []) {
      const href = p && p.links && p.links[0];
      if (!href) continue;
      const key = BACKUP.pdfKey(p);
      if (pdfSaved[key]) continue;
      try {
        const url = /^https?:/i.test(href) ? href : BASE + (href.startsWith('/') ? href : '/VM/' + href);
        const data64 = await downloadPdf(url);
        if (data64) await savePdf(key, data64);
      } catch (e) {}
    }
  }
  async function openReport(href, payout) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    const url = /^https?:/i.test(href) ? href : BASE + (href.startsWith('/') ? href : '/VM/' + href);
    const key = payout ? BACKUP.pdfKey(payout) : '';
    if (key && pdfSaved[key] && await openStoredPdf(key)) return;
    if (deviceOffline()) {
      $('note').textContent = key && pdfSaved[key] ? 'Rapor açılamadı.' : 'Çevrimdışı: bu rapor telefona henüz kaydedilmedi.';
      return;
    }
    if (!P || !P.CapacitorHttp || !P.Filesystem) { window.open(url, '_blank'); return; }
    busy(true);
    try {
      const data64 = await downloadPdf(url);
      if (key && data64) await savePdf(key, data64);
      if (key && await openStoredPdf(key)) return;
      const name = 'rapor-' + Date.now() + '.pdf';
      const w = await P.Filesystem.writeFile({ path: name, data: data64, directory: 'CACHE' });
      if (P.FileOpener) await P.FileOpener.open({ filePath: w.uri, contentType: 'application/pdf' });
      else if (P.Share) await P.Share.share({ title: 'Ödeme raporu', url: w.uri });
    } catch (e) {
      if (key && await openStoredPdf(key)) return;
      $('note').textContent = 'Rapor açılamadı: ' + e.message;
    } finally { busy(false); }
  }

  // ---- UI ----
  const trDate = iso => { const [y, m, d] = String(iso || '').split('-').map(Number); return d + ' ' + AY()[m - 1] + (y !== new Date().getFullYear() ? ' ' + y : ''); };
  const monthLabel = l => {
    const m = /^([A-Za-z]{3})-(\d{2})$/.exec(l);
    return m && EN[m[1]] != null ? AYU()[EN[m[1]]] + ' 20' + m[2] : (l === 'Till Year End' ? t('tillYearEnd') : l);
  };
  function applyI18n() {
    document.documentElement.lang = lang === 'th' ? 'th' : lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.getAttribute('data-i18n')); });
    if ($('helpBody')) $('helpBody').textContent = t('helpBody');
    if ($('portalLink')) $('portalLink').textContent = t('openPortal');
    if ($('helpLink')) $('helpLink').textContent = t('help');
    document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang ? 'true' : 'false'));
    syncCheckUi();
  }
  function syncCheckUi() {
    if ($('checkOn')) $('checkOn').setAttribute('aria-pressed', checksOn ? 'true' : 'false');
    if ($('checkOff')) $('checkOff').setAttribute('aria-pressed', checksOn ? 'false' : 'true');
    if ($('checkTimes')) $('checkTimes').style.opacity = checksOn ? '1' : '.45';
  }
  function armCheckTimer() {
    if (checkTimer) clearTimeout(checkTimer);
    checkTimer = null;
    if (!checksOn || !creds || !isNative) return;
    const wait = Math.max(1000, SCHEDULE.nextDue(Date.now()).getTime() - Date.now() + 800);
    checkTimer = setTimeout(async () => {
      checkTimer = null;
      await runDueCheck();
      armCheckTimer();
    }, wait);
  }
  async function markCheckSlot() {
    if (!checksOn) return;
    const due = SCHEDULE.latestDue(Date.now());
    if (!due || !SCHEDULE.isDue(Date.now(), lastCheckSlot)) return;
    lastCheckSlot = due.getTime();
    await store.set('lastCheckSlot', String(lastCheckSlot));
  }
  async function syncReminders() {
    if (!LN) return;
    try { await LN.cancel({ notifications: SCHEDULE.reminderIds.map(id => ({ id })) }); } catch (e) {}
    if (!checksOn || !creds) return;
    try {
      await LN.schedule({
        notifications: SCHEDULE.HOURS.map((hour, i) => ({
          id: SCHEDULE.reminderIds[i],
          title: t('checkReminderTitle'),
          body: t('checkReminderBody'),
          schedule: { on: { hour, minute: 0 }, allowWhileIdle: true }
        }))
      });
    } catch (e) {}
  }
  async function runDueCheck() {
    if (!checksOn || !creds || !isNative) return;
    if (!SCHEDULE.isDue(Date.now(), lastCheckSlot)) return;
    await refresh();
  }
  async function setChecksOn(on) {
    checksOn = !!on;
    await store.set('stayChecks', checksOn ? '1' : '0');
    syncCheckUi();
    if (checksOn && LN) { try { await LN.requestPermissions(); } catch (e) {} }
    await syncReminders();
    armCheckTimer();
    if (checksOn) await runDueCheck();
  }
  function monthFigures(y, m, share) {
    const look = outlookFor(y, m);
    if (look) return { y, m, nights: look.nights, occupancy: look.occupancy, revenue: look.revenue, net: look.net };
    const prefix = y + '-' + pad(m) + '-';
    const days = ((data && data.days) || []).filter(d => d.date && d.date.indexOf(prefix) === 0 && d.status);
    const revenue = days.reduce((s, d) => s + (d.price || 0), 0);
    const dim = new Date(y, m, 0).getDate();
    return { y, m, nights: days.length, occupancy: dim ? days.length / dim * 100 : 0, revenue, net: Math.round(revenue * (share || 0.7)) };
  }
  function sumYear(year, share) {
    let nights = 0, revenue = 0, net = 0;
    for (let m = 1; m <= 12; m++) {
      const fig = monthFigures(year, m, share);
      nights += fig.nights;
      revenue += fig.revenue;
      net += fig.net;
    }
    const days = ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0) ? 366 : 365;
    return { nights, revenue, net, occupancy: days ? nights / days * 100 : 0 };
  }
  function outlookFor(y, m) {
    const want = Object.keys(EN).find(k => EN[k] === m - 1);
    const yy = String(y).slice(2);
    return ((data && data.outlook) || []).find(x => x.label === want + '-' + yy) || null;
  }
  function yearMonths(year) {
    const yr = ((data && data.revenue) || {})[year] || { months: [], year: 0 };
    const months = Array.from({ length: 12 }, (_, i) => Number((yr.months || [])[i]) || 0);
    ((data && data.outlook) || []).forEach(o => {
      const m = /^([A-Za-z]{3})-(\d{2})$/.exec(o.label || '');
      if (!m || EN[m[1]] == null) return;
      if (String(2000 + Number(m[2])) === String(year) && !months[EN[m[1]]] && o.revenue) months[EN[m[1]]] = o.revenue;
    });
    const sum = months.reduce((s, v) => s + v, 0);
    return { months, year: yr.year || sum };
  }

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
    const start = new Date();
    const window3 = [];
    for (let k = 0; k < 3; k++) {
      const dt = new Date(start.getFullYear(), start.getMonth() + k, 1);
      window3.push(monthFigures(dt.getFullYear(), dt.getMonth() + 1, share));
    }
    const winNights = window3.reduce((s, x) => s + x.nights, 0);
    const winRev = window3.reduce((s, x) => s + x.revenue, 0);
    const winNet = window3.reduce((s, x) => s + x.net, 0);
    const winDays = window3.reduce((s, x) => s + new Date(x.y, x.m, 0).getDate(), 0);
    const winOcc = winDays ? winNights / winDays * 100 : 0;
    const first = window3[0], last = window3[2];
    const range = first && last
      ? AYU()[first.m - 1] + ' ' + first.y + ' – ' + AYU()[last.m - 1] + ' ' + last.y
      : t('threeMonths');
    $('curLbl').textContent = range + ' · ' + t('netLeft');
    $('curNet').textContent = '฿ ' + fmt(winNet);
    $('kNights').textContent = winNights;
    $('kOcc').textContent = '%' + Math.round(winOcc);
    $('kRev').textContent = fmt(winRev);
    $('occBar').style.width = Math.min(100, winOcc) + '%';
    $('heroMonths').innerHTML = window3.map(x =>
      `<div><h3>${esc(AY()[x.m - 1])}</h3><b>฿${fmt(x.net)}</b><span>${x.nights} ${esc(t('nightsWord'))} · %${Math.round(x.occupancy)}</span><span>${esc(t('grossWord'))} ฿${fmt(x.revenue)}</span></div>`
    ).join('');
    $('upd').textContent = t('updated') + ': ' + new Date(data.fetchedAt).toLocaleString(loc()) + (data.property ? ' · ' + data.property : '');

    const endYear = start.getFullYear();
    const till = (o || []).find(x => x.label === 'Till Year End');
    const tillCard = till || sumYear(endYear, share);
    const nextYear = sumYear(endYear + 1, share);
    const endTitle = lang === 'en' ? t('yearEndThrough') + ' ' + endYear : endYear + ' ' + t('yearEndThrough');
    $('yearAhead').innerHTML =
      `<div><h3>${esc(endTitle)}</h3><b>฿ ${fmt(tillCard.net)}</b><span>${tillCard.nights} ${esc(t('nightsWord'))} · %${Math.round(tillCard.occupancy)}</span><span>${esc(t('grossWord'))} ฿${fmt(tillCard.revenue)}</span></div>` +
      `<div><h3>${endYear + 1} ${esc(t('yearSummaryShort'))}</h3><b>฿ ${fmt(nextYear.net)}</b><span>${nextYear.nights} ${esc(t('nightsWord'))} · %${Math.round(nextYear.occupancy)}</span><span>${esc(t('grossWord'))} ฿${fmt(nextYear.revenue)}</span></div>`;

    const years = Object.keys(data.revenue || {});
    ['2024', '2025', '2026', String(new Date().getFullYear())].forEach(y => { if (!years.includes(y)) years.push(y); });
    years.sort().reverse();
    const now = new Date();
    if (!selYear || !years.includes(selYear)) selYear = years.includes(String(now.getFullYear())) ? String(now.getFullYear()) : years[0];
    $('ytabs').innerHTML = years.map(y => `<button data-y="${esc(y)}" aria-pressed="${y === selYear}">${esc(y)}</button>`).join('');
    const yr = yearMonths(selYear);
    const yearLedger = ledgers[+selYear] || null;
    if (yearLedger && ledgerYear !== +selYear) {
      ledgerYear = +selYear;
      ledger = yearLedger;
      openLed = null;
    } else if (yearLedger) {
      ledger = yearLedger;
    }
    const combined = yearLedger ? LEDGER.combineYear(yearLedger, yr.months, share) : null;
    const rev = combined ? combined.income : (yr.year || yr.months.reduce((s, v) => s + v, 0));
    const net = combined ? combined.net : rev * share;
    const adr = ((data.adr || {})[selYear] || {}).year || 0;
    $('yrTitle').textContent = (selYear || '') + ' ' + t('yearSummary');
    $('yNet').textContent = '฿ ' + fmt(net);
    $('yRev').textContent = '฿ ' + fmt(rev);
    $('yFee').textContent = '฿ ' + fmt(rev - net) + (combined ? '' : ' (%' + Math.round((1 - share) * 100) + ')');
    $('yAdr').textContent = adr ? fmt(adr) : '—';
    const revLabel = document.querySelector('#yRev + span');
    const netLabel = document.querySelector('#yNet + span');
    if (revLabel) revLabel.textContent = combined ? t('totalIncome') : t('grossRent');
    if (netLabel) netLabel.textContent = combined ? t('netLeft') : t('netEstimate');
    if ($('yearEmpty')) $('yearEmpty').textContent = rev ? '' : t('noYearData');

    renderCalendar();
    renderLedger();
    renderReport();
    applyI18n();
    renderHistory();
    applyModuleLayout();
    if (sessionNotice) showBackup(sessionNotice, true, true);
    else showBackup();

    $('note').textContent = '';
  }

  const MODULE_ICON = {
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 5v5h5"/><path d="M12 8v5l3 2"/></svg>',
    year: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></svg>',
    summary: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8M8 8h5"/></svg>',
    report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 19V10M12 19V5M19 19v-6"/></svg>',
    ledger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>'
  };
  const MODULE_LABEL = {
    calendar: 'calendar', history: 'history', year: 'yearLook', summary: 'yearSummaryTitle', report: 'reportTitle', ledger: 'ledgerTitle'
  };

  function applyModuleLayout() {
    const main = document.querySelector('main');
    const settings = main && main.querySelector('[data-module="settings"]');
    if (!main || !settings) return;
    moduleLayout = LAYOUT.normalize(moduleLayout);
    moduleLayout.order.forEach(id => {
      const section = main.querySelector('[data-module="' + id + '"]');
      if (!section) return;
      section.classList.toggle('hide', !!moduleLayout.hidden[id]);
      main.insertBefore(section, settings);
    });
    renderModuleList();
  }

  function renderModuleList() {
    const box = $('moduleList');
    if (!box) return;
    moduleLayout = LAYOUT.normalize(moduleLayout);
    box.innerHTML = moduleLayout.order.map((id, index) => {
      const hidden = !!moduleLayout.hidden[id];
      const up = index === 0 ? ' disabled' : '';
      const down = index === moduleLayout.order.length - 1 ? ' disabled' : '';
      return `<div class="modrow${hidden ? ' off' : ''}"><span class="mark">${MODULE_ICON[id]}</span><b>${esc(t(MODULE_LABEL[id]))}${hidden ? `<small>${esc(t('moduleHidden'))}</small>` : ''}</b><span class="modbtns"><button type="button" data-mod-up="${id}" aria-label="${esc(t('moduleUp'))}"${up}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 14l6-6 6 6"/></svg></button><button type="button" data-mod-down="${id}" aria-label="${esc(t('moduleDown'))}"${down}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 10l6 6 6-6"/></svg></button><button type="button" data-mod-hide="${id}" aria-label="${esc(hidden ? t('moduleShow') : t('moduleHide'))}" aria-pressed="${hidden ? 'true' : 'false'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${hidden ? '<path d="M3 3l18 18"/><path d="M10.6 10.6A2 2 0 0 0 12 16a2 2 0 0 0 1.4-.6"/><path d="M9.9 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a16 16 0 0 1-3.2 4.4M6.1 6.1A16 16 0 0 0 2 12c1 2.5 5 7 10 7a10 10 0 0 0 4.2-.9"/>' : '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'}</svg></button></span></div>`;
    }).join('');
  }

  async function saveModuleLayout() {
    moduleLayout = LAYOUT.normalize(moduleLayout);
    await store.set('moduleLayout', JSON.stringify(moduleLayout));
    applyModuleLayout();
  }

  function historyWhenText() {
    const at = data && data.fetchedAt ? new Date(data.fetchedAt) : null;
    if (!at || isNaN(at.getTime())) return t('historyNoCheck');
    const day = at.toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' });
    const clock = at.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
    return t('historyChecked') + ' · ' + day + ' · ' + clock;
  }

  function renderHistory() {
    const box = $('hist');
    if (!box) return;
    if ($('histWhen')) $('histWhen').textContent = historyWhenText();
    history = BACKUP.dedupeHistory(history);
    if (!history.length) {
      box.innerHTML = `<p class="hint">${esc(t('historyEmpty'))}</p>`;
      return;
    }
    const years = BACKUP.historyYears(history);
    if (!histYear || years.indexOf(histYear) < 0) histYear = years[0];
    const rows = BACKUP.historyForYear(history, histYear).map(ev => {
      const s = ev.stay || {};
      const title = ev.type === 'removed' ? t('histRemovedShort') : (ev.type === 'changed' ? t('histChangedShort') : t('histNewShort'));
      const range = trDate(s.checkin) + (s.checkout ? ' → ' + trDate(s.checkout) : '');
      const before = ev.before ? `<span class="sub">${esc(t('before'))}: ${esc(trDate(ev.before.checkin))}${ev.before.checkout ? ' → ' + esc(trDate(ev.before.checkout)) : ''} · ${ev.before.nights} ${esc(t('nightsWord'))} · ฿${fmt(ev.before.total)}</span>` : '';
      const present = ev.type === 'removed' && ((data && data.stays) || []).some(stay => stay && stay.checkin === s.checkin);
      const back = present ? `<span class="sub">${esc(t('histPresent'))}</span>` : '';
      const at = new Date(ev.at || Date.now());
      const day = at.toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
      const clock = at.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
      return `<tr class="${esc(ev.type)}"><td>${esc(day)}<span class="sub">${esc(clock)}</span></td><td>${esc(title)}${back}</td><td>${esc(range)}${before}</td><td class="r">${s.nights || 0}</td><td class="r">฿${fmt(s.total || 0)}</td></tr>`;
    }).join('');
    const yearButtons = years.length
      ? `<div class="ytabs">${years.map(year => `<button type="button" data-hy="${esc(year)}" aria-pressed="${year === histYear}">${esc(year)}</button>`).join('')}</div>`
      : '';
    box.innerHTML = yearButtons +
      `<table><thead><tr><th>${esc(t('histDate'))}</th><th>${esc(t('histKind'))}</th><th>${esc(t('histStay'))}</th><th class="r">${esc(t('nights'))}</th><th class="r">${esc(t('histAmount'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
    if (deviceOffline()) {
      if (data) {
        render();
        show('app');
        $('note').textContent = t('offlineBackup');
      } else {
        $('note').textContent = t('offlineNeedFirst');
      }
      return;
    }
    const had = !!data;
    if (!had) busy(true);
    try {
      const prev = data;
      const next = await pull();
      await compareAndNotify(prev, next);
      data = next;
      await saveBackup(data);
      await markCheckSlot();
      clearSession();
      render();
      show('app');
    } catch (e) {
      if ((e.message === 'SESSION' || e.message === 'LOGIN') && data) {
        render();
        show('app');
        showSession(t('sessionKept'));
      } else if (e.message === 'SESSION' || e.message === 'LOGIN') {
        show('login');
        $('lerr').textContent = e.message === 'LOGIN' ? t('loginFail') : t('sessionExpired');
      } else if (data) {
        render();
        show('app');
        $('note').textContent = t('portalFail') + ' (' + e.message + '). ' + t('offlineBackup');
      } else {
        $('note').textContent = t('portalFail') + ' (' + e.message + ').';
      }
    } finally { busy(false); }
    } finally { refreshing = false; armCheckTimer(); }
  }

  $('lf').addEventListener('submit', async e => {
    e.preventDefault();
    $('lerr').textContent = '';
    if (!isNative) { $('lerr').textContent = t('browserOnly'); return; }
    const u = $('u').value.trim(), p = $('p').value;
    busy(true);
    try {
      const ok = await login(u, p);
      if (!ok) { $('lerr').textContent = t('loginFail'); return; }
      creds = { u, p };
      await store.set('user', u);
      if ($('rem').checked) await store.set('pass', p); else await store.del('pass');
      $('p').value = '';
      if (LN) { try { await LN.requestPermissions(); } catch (e) {} }
      await syncReminders();
      await refresh();
    } catch (err) {
      $('lerr').textContent = t('connError') + ': ' + err.message;
    } finally { busy(false); }
  });

  function looseIso(s) {
    const t = String(s || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/.exec(t);
    if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
    return '';
  }
  function showDate(s) {
    const iso = looseIso(s);
    return iso ? trDate(iso) : (s || '');
  }

  function dayClass(status) {
    const s = String(status || '').toLowerCase();
    if (/check\s*-?\s*in/.test(s) || /check\s*-?\s*out/.test(s)) return 'turn';
    if (/owner/.test(s)) return 'owner';
    if (s) return 'booked';
    return '';
  }
  function dayMark(status) {
    const s = String(status || '').toLowerCase();
    const inn = /check\s*-?\s*in/.test(s), out = /check\s*-?\s*out/.test(s);
    if (inn && out) return t('markBoth');
    if (inn) return t('markIn');
    if (out) return t('markOut');
    return '';
  }
  function statusText(status) {
    const s = String(status || '').toLowerCase();
    if (!s) return t('emptyDay');
    if (/owner/.test(s) && /check\s*-?\s*in/.test(s) && /check\s*-?\s*out/.test(s)) return t('ownerBoth');
    if (/owner/.test(s) && /check\s*-?\s*in/.test(s)) return t('ownerIn');
    if (/owner/.test(s) && /check\s*-?\s*out/.test(s)) return t('ownerOut');
    if (/owner/.test(s)) return t('ownerDay');
    if (/check\s*-?\s*in/.test(s) && /check\s*-?\s*out/.test(s)) return t('bothDay');
    if (/check\s*-?\s*in/.test(s)) return t('checkinDay');
    if (/check\s*-?\s*out/.test(s)) return t('checkoutDay');
    return t('bookedDay');
  }

  function monthGrid(y, m, map, tIso) {
    const first = new Date(y, m - 1, 1);
    const lead = (first.getDay() + 6) % 7;
    const dim = new Date(y, m, 0).getDate();
    const wd = I18N.weekdays(lang);
    let html = wd.map(x => `<div class="wd">${x}</div>`).join('');
    for (let i = 0; i < lead; i++) html += '<button type="button" class="mute" disabled></button>';
    let known = 0, booked = 0, gross = 0;
    for (let d = 1; d <= dim; d++) {
      const iso = isoOf(y, m, d);
      const info = map[iso];
      if (info) known++;
      if (info && info.status) booked++;
      if (info && info.price && info.status) gross += info.price;
      const cls = [info ? dayClass(info.status) : 'mute', info && info.price ? 'priced' : '', iso === tIso ? 'today' : '', iso === selDay ? 'sel' : ''].filter(Boolean).join(' ');
      const mark = info ? dayMark(info.status) : '';
      const price = info && info.price ? `<em class="px">${Math.round(info.price)}</em>` : '';
      html += `<button type="button" class="${cls}" data-day="${iso}"><span class="dn">${d}</span>${mark ? `<small>${mark}</small>` : ''}${price}</button>`;
    }
    return { html, known, booked, gross, dim };
  }

  function calendarCards(startY, startM, count) {
    const today = new Date();
    const tIso = isoOf(today.getFullYear(), today.getMonth() + 1, today.getDate());
    const map = {};
    (data.days || []).forEach(d => { map[d.date] = d; });
    const cards = [];
    let known = 0, booked = 0;
    for (let k = 0; k < count; k++) {
      const dt = new Date(startY, startM - 1 + k, 1);
      const y = dt.getFullYear(), m = dt.getMonth() + 1;
      const grid = monthGrid(y, m, map, tIso);
      known += grid.known;
      booked += grid.booked;
      const look = outlookFor(y, m);
      const nights = look ? look.nights : grid.booked;
      const occ = look ? Math.round(look.occupancy) : (grid.dim ? Math.round(grid.booked / grid.dim * 100) : 0);
      const gross = look ? look.revenue : grid.gross;
      const share = (data.outlook || [])[0];
      const ratio = share && share.revenue > 0 && share.net > 0 ? share.net / share.revenue : 0.7;
      const net = look ? look.net : Math.round(gross * ratio);
      cards.push(`<article class="month"><h3>${esc(AYU()[m - 1])} ${y}</h3><b class="net">฿ ${fmt(net)}<small>${esc(t('netWord'))} · ${esc(t('netLeft'))}</small></b><div class="cal">${grid.html}</div><div class="mstats"><div><b>${nights}</b><span>${esc(t('daysFull'))}</span></div><div><b>%${occ}</b><span>${esc(t('occupancy'))}</span></div><div><b>฿${fmt(gross)}</b><span>${esc(t('grossWord'))}</span></div></div></article>`);
    }
    return { html: cards.join(''), known, booked, map };
  }

  function renderCalendar() {
    const today = new Date();
    const tIso = isoOf(today.getFullYear(), today.getMonth() + 1, today.getDate());
    if (!cal) cal = { y: today.getFullYear(), m: today.getMonth() + 1 };
    const last = new Date(cal.y, cal.m + 1, 1);
    $('calTitle').textContent = AYU()[cal.m - 1] + ' ' + cal.y + ' – ' + AYU()[last.getMonth()] + ' ' + last.getFullYear();
    const built = calendarCards(cal.y, cal.m, 3);
    const known = built.known, booked = built.booked, map = built.map;
    calSlide = false;
    $('months').innerHTML = built.html;
    $('months').style.transform = '';
    $('months').classList.remove('armed', 'dragging', 'sliding');
    const picked = selDay && map[selDay];
    if (selDay) {
      $('dayInfo').textContent = trDate(selDay) + ' · ' + (picked ? statusText(picked.status) + (picked.price ? ' · ฿' + fmt2(picked.price) : '') : t('noDayData'));
    } else if (!known) {
      $('dayInfo').textContent = data.calendarOk === false ? t('calendarUnread') : t('noMonth');
    } else {
      $('dayInfo').textContent = booked + ' ' + t('dayBookedCount');
    }

    const monthStart = isoOf(cal.y, cal.m, 1);
    const endDt = new Date(cal.y, cal.m + 2, 0);
    const monthEnd = isoOf(endDt.getFullYear(), endDt.getMonth() + 1, endDt.getDate());
    const stays = (data.stays || []).filter(s => s.checkin <= monthEnd && (!s.checkout || s.checkout >= monthStart));
    $('stays').innerHTML = stays.map(s => {
      const nowStay = s.checkin <= tIso && (!s.checkout || s.checkout > tIso);
      const owner = s.kind === 'owner';
      return `<div class="${nowStay ? 'now' : ''}"><b>${esc(trDate(s.checkin))} → ${s.checkout ? esc(trDate(s.checkout)) : esc(t('ongoing'))}</b><span class="r">${owner ? esc(t('owner')) : '฿ ' + fmt(s.total)}</span><span>${s.nights} ${esc(t('nightsWord'))}${s.fromBefore ? ' · ' + esc(t('fromBefore')) : ''}${nowStay ? ' · ' + esc(t('nowInside')) : ''}${owner ? ' · ' + esc(t('ownerStay')) : ''}</span><span style="text-align:end">${!owner && s.nights ? '฿' + fmt(s.total / s.nights) + '/' + esc(t('nightsWord')) : ''}</span></div>`;
    }).join('') || `<p class="hint">${data.calendarOk === false ? esc(t('calendarUnreadShort')) : esc(t('noStay'))}</p>`;
  }

  function fillLedgerForm(index) {
    const m = ledger.months[index] || {};
    $('ledMonth').value = String(index);
    $('ledNights').value = m.nights == null ? '' : m.nights;
    $('ledRoom').value = m.room == null ? '' : m.room;
    $('ledElec').value = m.elecUnits == null ? '' : m.elecUnits;
    $('ledWater').value = m.waterUnits == null ? '' : m.waterUnits;
    $('ledStmt').value = m.statementNet == null ? '' : m.statementNet;
  }

  function reportShare() {
    const cur = ((data && data.outlook) || [])[0] || {};
    return cur.revenue > 0 && cur.net > 0 ? cur.net / cur.revenue : 0.7;
  }

  function reportLive() {
    const year = 2026, index = 11;
    const statement = ledgers[year] && LEDGER.summarize(ledgers[year]).months[index];
    if (statement && statement.filled) return null;
    if (!data) return null;
    const hasOutlook = !!outlookFor(year, index + 1);
    const hasDays = ((data.days) || []).some(day => String(day.date || '').indexOf('2026-12-') === 0);
    const portalMonth = Number(((((data.revenue) || {})[2026] || {}).months || [])[index]) || 0;
    if (!hasOutlook && !hasDays && !portalMonth) return null;
    const fig = monthFigures(year, index + 1, reportShare());
    const room = fig.revenue || portalMonth || 0;
    const received = hasOutlook || fig.revenue ? fig.net : Math.round(room * reportShare());
    return {
      months: [{
        year, index,
        nights: fig.nights || 0,
        occupancy: (fig.occupancy || 0) / 100,
        room,
        received
      }]
    };
  }

  function reportLabels() {
    return {
      locale: loc(),
      title: t('reportTitle'),
      reportName: 'Citygate P111 · ' + t('reportTitle'),
      subtitle: reportLive() ? t('reportHint') + ' ' + t('reportPartial') : t('reportHint'),
      generated: new Date().toLocaleDateString(loc()),
      chartBars: t('reportBars'),
      chartTrend: t('reportTrend'),
      chartShare: t('reportShare'),
      heatNote: reportLive() ? t('reportHeat') + ' ' + t('reportPartial') : t('reportHeat'),
      avgNote: reportLive() ? t('reportAvgPartial') : t('reportAvgNote'),
      monthShort: AY(),
      yearsTitle: t('yearCompare'),
      monthCompare: t('monthCompare'),
      monthList: t('monthList'),
      allAvg: t('allAverage'),
      year: t('yearWord'),
      month: t('month'),
      months: reportLive() ? t('reportMonths') : t('filledMonths'),
      net: t('received'),
      room: t('roomIncome'),
      nights: t('nights'),
      occupancy: t('occupancy'),
      adr: t('avgNight'),
      citygate: t('citygateShare'),
      tax: t('withholding'),
      avg: t('monthAverage'),
      total: t('allTotal'),
      monthNames: AYU()
    };
  }

  function moneyCell(n) {
    return n == null ? '—' : '฿' + fmt2(n);
  }

  const YEAR_TONE = { 2024: '#0d5c7a', 2025: '#e07a3d', 2026: '#1f8a62' };

  function heatTone(value, max) {
    if (value == null || !max) return { bg: 'var(--sea2)', ink: 'var(--mute)' };
    const t = Math.max(0, Math.min(1, value / max));
    const mix = (a, b) => Math.round(a + (b - a) * t);
    const bg = `rgb(${mix(231, 13)},${mix(243, 92)},${mix(241, 122)})`;
    return { bg, ink: t > 0.58 ? '#fff' : '#0c2430' };
  }

  function barChart(report) {
    const w = 360, h = 220, left = 42, top = 14, plotW = 306, plotH = 150;
    const max = Math.max(1, ...report.years.map(year => Math.max(year.room || 0, year.received || 0)));
    const nice = Math.ceil(max / 100000) * 100000 || 100000;
    let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(t('reportBars'))}">`;
    for (let i = 0; i <= 4; i++) {
      const y = top + plotH - plotH * i / 4;
      svg += `<line x1="${left}" y1="${y}" x2="${left + plotW}" y2="${y}" stroke="currentColor" stroke-opacity=".12"/>`;
      svg += `<text x="${left - 6}" y="${y + 4}" text-anchor="end" font-size="12" fill="currentColor" opacity=".8">${Math.round(nice * i / 4 / 1000)}k</text>`;
    }
    const group = plotW / report.years.length;
    report.years.forEach((year, i) => {
      const cx = left + i * group + group / 2;
      [[year.room || 0, '#9ec5d1', -16], [year.received || 0, YEAR_TONE[year.year] || '#0d5c7a', 4]].forEach(pair => {
        const bh = plotH * pair[0] / nice;
        svg += `<rect x="${cx + pair[2]}" y="${top + plotH - bh}" width="14" height="${Math.max(bh, 0)}" rx="3" fill="${pair[1]}"/>`;
      });
      svg += `<text x="${cx}" y="${top + plotH + 22}" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${year.year}</text>`;
    });
    svg += '</svg>';
    return svg;
  }

  function shareChart(report) {
    const total = report.years.reduce((s, year) => s + (year.received || 0), 0) || 1;
    const cx = 78, cy = 78, r = 58;
    let angle = -Math.PI / 2;
    let svg = `<svg viewBox="0 0 156 156" role="img" aria-label="${esc(t('reportShare'))}">`;
    report.years.forEach(year => {
      const slice = ((year.received || 0) / total) * Math.PI * 2;
      const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
      angle += slice;
      const x2 = cx + r * Math.cos(angle), y2 = cy + r * Math.sin(angle);
      const large = slice > Math.PI ? 1 : 0;
      svg += `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z" fill="${YEAR_TONE[year.year] || '#0d5c7a'}"/>`;
    });
    svg += `<circle cx="${cx}" cy="${cy}" r="34" fill="var(--card)"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${Math.round(report.received / 1000)}k</text></svg>`;
    return svg;
  }

  function trendChart(report) {
    const w = 360, h = 220, left = 40, top = 14, plotW = 308, plotH = 148;
    const maxNet = Math.max(1, ...report.months.filter(m => m.filled).map(m => m.received || 0));
    const nice = Math.ceil(maxNet / 20000) * 20000 || 20000;
    let svg = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(t('reportTrend'))}">`;
    for (let i = 0; i <= 4; i++) {
      const y = top + plotH - plotH * i / 4;
      svg += `<line x1="${left}" y1="${y}" x2="${left + plotW}" y2="${y}" stroke="currentColor" stroke-opacity=".12"/>`;
      svg += `<text x="${left - 6}" y="${y + 4}" text-anchor="end" font-size="12" fill="currentColor" opacity=".8">${Math.round(nice * i / 4 / 1000)}k</text>`;
    }
    AY().forEach((name, i) => {
      const x = left + plotW * i / 11;
      svg += `<text x="${x}" y="${top + plotH + 20}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".85">${esc(name)}</text>`;
    });
    report.years.forEach(year => {
      const color = YEAR_TONE[year.year] || '#0d5c7a';
      let d = '', open = false;
      const dots = [];
      year.months.forEach((month, i) => {
        if (!month.filled) { open = false; return; }
        const x = left + plotW * i / 11;
        const y = top + plotH - plotH * (month.received || 0) / nice;
        d += (open ? ' L ' : ' M ') + x + ' ' + y;
        open = true;
        dots.push(`<circle cx="${x}" cy="${y}" r="3.5" fill="${color}"/>`);
      });
      if (d) svg += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5"/>` + dots.join('');
    });
    svg += '</svg>';
    return svg;
  }

  function renderReport() {
    const box = $('reportBody');
    if (!box || !window.REPORT) return;
    const report = REPORT.build(ledgers, reportLive());
    const maxNet = Math.max(1, ...report.months.filter(m => m.filled).map(m => m.received || 0));
    const occ = report.occupancy == null ? '—' : '%' + Math.round(report.occupancy * 100);
    const yearCards = report.years.map(year => `<article class="ryear" data-year="${year.year}"><b>${year.year}</b><span class="r">${moneyCell(year.filledCount ? year.received : null)}${year.partial ? '*' : ''}</span><span>${year.filledCount} ${esc(report.partialCount ? t('reportMonths') : t('filledMonths'))} · ${year.filledCount ? year.nights : '—'} ${esc(t('nightsWord'))} · ${year.occupancy == null ? '—' : '%' + Math.round(year.occupancy * 100)}</span><span style="text-align:end">${esc(t('roomIncome'))} ${moneyCell(year.filledCount ? year.room : null)}</span><span>${esc(t('monthAverage'))}</span><span style="text-align:end">${moneyCell(year.avgReceived)}</span></article>`).join('');
    const shareLegend = report.years.map(year => {
      const pct = Math.round(((year.received || 0) / (report.received || 1)) * 100);
      return `<span><i style="background:${YEAR_TONE[year.year]}"></i>${year.year} · ${moneyCell(year.received)}${year.partial ? '*' : ''} · %${pct}</span>`;
    }).join('');
    const cmpHead = `<tr><th>${esc(t('month'))}</th>${report.years.map(year => `<th>${year.year}</th>`).join('')}</tr>`;
    const cmpRows = report.compare.map(item => `<tr><td>${esc(AYU()[item.index])}</td>${item.cells.map(cell => {
      const tone = heatTone(cell.filled ? cell.received : null, maxNet);
      const text = cell.filled ? moneyCell(cell.received) + (cell.partial ? '*' : '') : '—';
      return `<td><i style="background:${tone.bg};color:${tone.ink}">${text}</i></td>`;
    }).join('')}</tr>`).join('');
    const listRows = report.months.map(month => {
      const bar = month.filled ? `<span class="mbar"><i style="width:${Math.round((month.received || 0) / maxNet * 100)}%;background:${YEAR_TONE[month.year]}"></i></span>` : '';
      return `<tr><td>${esc(AYU()[month.index])} ${month.year}${month.partial ? ' *' : ''}${bar}</td><td>${month.filled ? month.nights : '—'}</td><td>${month.filled ? moneyCell(month.room) : '—'}</td><td>${month.filled ? moneyCell(month.received) + (month.partial ? '*' : '') : '—'}</td></tr>`;
    }).join('');
    box.innerHTML =
      `<div class="rkpis"><div><span>${esc(t('allTotal'))} · ${esc(t('received'))}</span><b>฿ ${fmt2(report.received || 0)}</b></div><div><span>${esc(t('roomIncome'))}</span><b>฿ ${fmt2(report.room || 0)}</b></div><div><span>${esc(t('nights'))}</span><b>${report.nights}</b></div><div><span>${esc(t('occupancy'))}</span><b>${occ}</b></div></div>` +
      `<div class="card"><h3>${esc(t('yearCompare'))}</h3><div class="led">${yearCards}</div></div>` +
      `<div class="card rchart"><h3>${esc(t('reportBars'))}</h3>${barChart(report)}<div class="rlegend"><span><i style="background:#9ec5d1"></i>${esc(t('roomIncome'))}</span>${report.years.map(year => `<span><i style="background:${YEAR_TONE[year.year]}"></i>${year.year} ${esc(t('received'))}</span>`).join('')}</div></div>` +
      `<div class="card rchart"><h3>${esc(t('reportShare'))}</h3><div class="rshare">${shareChart(report)}<div class="rlegend" style="display:grid">${shareLegend}</div></div></div>` +
      `<div class="card rchart"><h3>${esc(t('reportTrend'))}</h3>${trendChart(report)}<div class="rlegend">${report.years.map(year => `<span><i style="background:${YEAR_TONE[year.year]}"></i>${year.year}</span>`).join('')}</div></div>` +
      `<div class="card rep heat"><h3>${esc(t('monthCompare'))}</h3><table>${cmpHead}${cmpRows}</table><p class="hint">${esc(t('reportHeat'))}</p></div>` +
      `<div class="card rep"><h3>${esc(t('monthList'))}</h3><table><tr><th>${esc(t('month'))}</th><th>${esc(t('nights'))}</th><th>${esc(t('roomIncome'))}</th><th>${esc(t('received'))}</th></tr>${listRows}</table></div>` +
      `<div class="yr ravg"><div class="acc"><b>฿ ${fmt2(report.avgReceived || 0)}</b><span>${esc(t('allAverage'))} · ${esc(t('received'))}</span></div><div><b>฿ ${fmt2(report.avgRoom || 0)}</b><span>${esc(t('allAverage'))} · ${esc(t('roomIncome'))}</span></div><div><b>${report.avgNights == null ? '—' : fmt2(report.avgNights)}</b><span>${esc(t('allAverage'))} · ${esc(t('nights'))}</span></div><div><b>${report.filledCount}</b><span>${esc(report.partialCount ? t('reportMonths') : t('filledMonths'))}</span></div></div>` +
      (report.partialCount ? `<p class="hint">${esc(t('reportPartial'))}</p>` : '');
    if ($('reportHint')) $('reportHint').textContent = report.partialCount ? t('reportHint') + ' ' + t('reportPartial') : t('reportHint');
  }

  async function saveReportPdf() {
    if (!window.REPORT) return;
    $('reportMsg').textContent = t('reportBuilding');
    try {
      const report = REPORT.build(ledgers, reportLive());
      const pages = REPORT.drawPages(report, reportLabels());
      const bytes = REPORT.pdfFromJpegs(pages);
      const base64 = REPORT.bytesToBase64(bytes);
      const P = window.Capacitor && window.Capacitor.Plugins;
      if (P && P.Filesystem) {
        await P.Filesystem.writeFile({ path: 'reports/citygate-p111-rapor.pdf', data: base64, directory: 'DATA', recursive: true });
        const uri = await P.Filesystem.getUri({ path: 'reports/citygate-p111-rapor.pdf', directory: 'DATA' });
        if (P.FileOpener) await P.FileOpener.open({ filePath: uri.uri, contentType: 'application/pdf' });
        else if (P.Share) await P.Share.share({ title: t('reportTitle'), url: uri.uri });
        $('reportMsg').textContent = t('reportSaved');
        return;
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'citygate-p111-rapor.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      $('reportMsg').textContent = t('reportSaved');
    } catch (e) {
      $('reportMsg').textContent = t('reportFail') + (e && e.message ? ': ' + e.message : '');
    }
  }

  function renderLedger() {
    const sum = LEDGER.summarize(ledger);
    $('ledSum').innerHTML = `
      <div class="acc"><b>฿ ${fmt2(sum.received)}</b><span>${esc(t('received'))}</span></div>
      <div><b>฿ ${fmt2(sum.room)}</b><span>${esc(t('roomIncome'))} · ${sum.filledCount}</span></div>
      <div><b>฿ ${fmt2(sum.tax)}</b><span>${esc(t('taxCredit'))}</span></div>
      <div><b>${sum.filledCount ? '%' + (sum.conversion * 100).toLocaleString(loc(), { maximumFractionDigits: 1 }) : '—'}</b><span>${esc(t('conversion'))}</span></div>`;
    const mx = Math.max(1, ...sum.months.map(m => m.filled ? m.received : 0));
    $('ledBars').innerHTML = sum.months.map(m =>
      `<div class="bar"><span class="m">${AY()[m.index]}</span><div class="t"><i style="width:${m.filled ? m.received / mx * 100 : 0}%"></i></div><span class="v">${m.filled ? '฿' + fmt(m.received) : '—'}</span></div>`
    ).join('');
    $('ledMonths').innerHTML = sum.months.map(m => {
      if (!m.filled) return `<article data-led="${m.index}"><b>${AYU()[m.index]}</b><span class="r">—</span><span>${esc(t('ledgerEmpty'))}</span><span></span></article>`;
      const diff = m.diff;
      const warn = diff != null && Math.abs(diff) >= 0.02;
      return `<article data-led="${m.index}" class="${openLed === m.index ? 'open' : ''}"><b>${AYU()[m.index]}</b><span class="r">฿ ${fmt2(m.received)}</span><span>${m.nights} ${esc(t('nightsWord'))} · %${Math.min(100, Math.round((m.occupancy || 0) * 100))} ${esc(t('occupancy'))}</span><span style="text-align:end">${esc(t('roomIncome'))} ฿${fmt2(m.room)}</span>${openLed === m.index ? `<div class="detail"><span>${esc(t('received'))}: ฿${fmt2(m.received)}</span><span>${esc(t('roomIncome'))}: ฿${fmt2(m.room)}</span><span>${esc(t('expenses'))}: ฿${fmt2(m.expenses)}</span><span>${esc(t('citygateShare'))}: ฿${fmt2(m.citygate)}</span><span>${esc(t('ownerShare'))}: ฿${fmt2(m.owner)}</span><span>${esc(t('withholding'))}: ฿${fmt2(m.tax)}</span><span>${esc(t('calculatedNet'))}: ฿${fmt2(m.net)}</span>${m.statementNet != null ? `<span>${esc(t('enteredNet'))}: ฿${fmt2(m.statementNet)}</span>` : ''}${warn ? `<span class="miss">${esc(t('difference'))}: ฿${fmt2(diff)}</span>` : ''}</div>` : ''}</article>`;
    }).join('');
    const ledSel = $('ledMonth').value;
    const yearChanged = ledgerFormYear !== ledger.year;
    $('ledMonth').innerHTML = AYU().map((name, i) => `<option value="${i}">${name} ${ledger.year}</option>`).join('');
    if (ledSel !== '' && !yearChanged) $('ledMonth').value = ledSel;
    else if (yearChanged) fillLedgerForm(0);
    else {
      const missing = sum.months.find(m => !m.filled);
      fillLedgerForm(missing ? missing.index : 0);
    }
    ledgerFormYear = ledger.year;
    $('ledNote').textContent = ledger.year + ' · ' + t('ledgerNote');
  }

  async function saveLedgerMonth(clear) {
    const index = +$('ledMonth').value;
    const month = clear ? LEDGER.normalizeMonth(null) : LEDGER.normalizeMonth({
      nights: $('ledNights').value, room: $('ledRoom').value, elecUnits: $('ledElec').value, waterUnits: $('ledWater').value, statementNet: $('ledStmt').value
    });
    if (!clear && month.room == null) { $('ledMsg').textContent = t('needRoom'); return; }
    month.edited = true;
    ledger.months[index] = month;
    ledgers[ledgerYear] = ledger;
    const years = {};
    Object.keys(ledgers).forEach(year => {
      years[year] = { months: ledgers[year].months.map(m => m && m.edited ? m : null) };
    });
    await store.set('ledger', JSON.stringify({ years }));
    openLed = index;
    $('ledMsg').textContent = AYU()[index] + ' ' + (clear ? t('cleared') : t('saved'));
    renderLedger();
    fillLedgerForm(index);
  }

  let calSlide = false;
  let calSlideTimer = 0;

  function playMonthSlide(step, from) {
    const months = $('months');
    const sample = months.querySelector('.month');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!sample || reduce) { renderCalendar(); return; }
    const cardW = sample.getBoundingClientRect().width;
    const gap = 4;
    const unit = cardW + gap;
    const origin = step > 0 ? from : cal;
    const built = calendarCards(origin.y, origin.m, 4);
    months.classList.remove('armed', 'dragging');
    months.classList.add('sliding');
    months.innerHTML = '<div class="month-track">' + built.html + '</div>';
    const track = months.querySelector('.month-track');
    Array.prototype.forEach.call(track.children, card => { card.style.width = cardW + 'px'; });
    track.style.width = (cardW * 4 + gap * 3) + 'px';
    const fromX = step > 0 ? 0 : -unit;
    const toX = step > 0 ? -unit : 0;
    track.style.transition = 'none';
    track.style.transform = 'translateX(' + fromX + 'px)';
    calSlide = true;
    const finish = () => {
      if (!calSlide) return;
      clearTimeout(calSlideTimer);
      renderCalendar();
    };
    track.addEventListener('transitionend', ev => {
      if (ev.target !== track || ev.propertyName !== 'transform') return;
      finish();
    });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!calSlide) return;
        track.style.transition = 'transform .38s cubic-bezier(.22,.8,.24,1)';
        track.style.transform = 'translateX(' + toX + 'px)';
      });
    });
    clearTimeout(calSlideTimer);
    calSlideTimer = setTimeout(finish, 520);
  }

  function shiftCalendar(step) {
    if (!step || calSlide) return;
    if (!cal) {
      const today = new Date();
      cal = { y: today.getFullYear(), m: today.getMonth() + 1 };
    }
    const from = { y: cal.y, m: cal.m };
    const d = new Date(cal.y, cal.m - 1 + step, 1);
    cal = { y: d.getFullYear(), m: d.getMonth() + 1 };
    selDay = null;
    playMonthSlide(step, from);
  }

  let calHold = null;
  let ignoreDayClick = false;
  const monthsEl = $('months');
  monthsEl.addEventListener('pointerdown', e => {
    if (calSlide) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (calHold) clearTimeout(calHold.timer);
    calHold = { id: e.pointerId, x: e.clientX, y: e.clientY, held: false, dx: 0, dy: 0, timer: 0 };
    calHold.timer = setTimeout(() => {
      if (!calHold || calHold.id !== e.pointerId) return;
      calHold.held = true;
      monthsEl.classList.add('armed');
      try { monthsEl.setPointerCapture(e.pointerId); } catch (err) {}
    }, CALDRAG.HOLD_MS);
  });
  monthsEl.addEventListener('pointermove', e => {
    if (!calHold || e.pointerId !== calHold.id) return;
    const dx = e.clientX - calHold.x;
    const dy = e.clientY - calHold.y;
    if (!calHold.held) {
      if (CALDRAG.movedTooFar(dx, dy)) {
        clearTimeout(calHold.timer);
        calHold = null;
      }
      return;
    }
    calHold.dx = dx;
    calHold.dy = dy;
    monthsEl.classList.add('dragging');
    e.preventDefault();
  });
  function endCalendarHold(e) {
    if (!calHold || (e && e.pointerId !== calHold.id)) return;
    clearTimeout(calHold.timer);
    const step = CALDRAG.stepForDrag(calHold.dx, calHold.dy, calHold.held);
    const held = calHold.held;
    calHold = null;
    monthsEl.classList.remove('armed', 'dragging');
    if (held) {
      ignoreDayClick = true;
      setTimeout(() => { ignoreDayClick = false; }, 500);
    }
    if (step) shiftCalendar(step);
  }
  monthsEl.addEventListener('pointerup', endCalendarHold);
  monthsEl.addEventListener('pointercancel', endCalendarHold);

  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) {
      if (b.dataset.y) { selYear = b.dataset.y; render(); }
      if (b.dataset.hy) { histYear = b.dataset.hy; renderHistory(); }
      if (b.dataset.modUp) { moduleLayout = LAYOUT.move(moduleLayout, b.dataset.modUp, -1); saveModuleLayout(); }
      if (b.dataset.modDown) { moduleLayout = LAYOUT.move(moduleLayout, b.dataset.modDown, 1); saveModuleLayout(); }
      if (b.dataset.modHide) { moduleLayout = LAYOUT.toggle(moduleLayout, b.dataset.modHide); saveModuleLayout(); }
      if (b.dataset.pdf) { const p = (data.payouts || [])[+b.dataset.pdf]; if (p) openReport((p.links && p.links[0]) || '', p); }
      if (b.dataset.day) {
        if (ignoreDayClick || calSlide) { ignoreDayClick = false; return; }
        selDay = b.dataset.day; renderCalendar();
      }
      if (b.id === 'calPrev' || b.id === 'calNext') shiftCalendar(b.id === 'calNext' ? 1 : -1);
    }
    const art = e.target.closest('[data-led]');
    if (art) {
      const index = +art.dataset.led;
      if (openLed === index) openLed = null;
      else {
        openLed = index;
        fillLedgerForm(openLed);
      }
      renderLedger();
    }
  });
  $('bakLogin').onclick = () => {
    $('lerr').textContent = '';
    $('loginBack').classList.toggle('hide', !data);
    show('login');
  };
  $('loginBack').onclick = () => {
    if (!data) return;
    show('app');
    if (sessionNotice) showBackup(sessionNotice, true, true);
  };
  $('refresh').onclick = refresh;
  if ($('reportPdf')) $('reportPdf').onclick = () => saveReportPdf();
  $('ledSave').onclick = () => saveLedgerMonth(false);
  $('ledClear').onclick = () => saveLedgerMonth(true);
  $('ledMonth').onchange = () => fillLedgerForm(+$('ledMonth').value);
  $('logout').onclick = async () => {
    if (!deviceOffline()) { try { await get('/VM/external-user/logout'); } catch (e) {} }
    creds = null;
    await store.del('pass');
    if (checkTimer) clearTimeout(checkTimer);
    checkTimer = null;
    await syncReminders();
    if (data) {
      render();
      show('app');
      showSession(t('loggedOut'));
    } else show('login');
  };
  document.querySelectorAll('[data-lang]').forEach(btn => {
    btn.onclick = async () => {
      lang = I18N.norm(btn.dataset.lang);
      await store.set('lang', lang);
      applyI18n();
      if ($('reportMsg')) $('reportMsg').textContent = '';
      if (data) render();
      readLocalVersion();
      syncReminders();
    };
  });
  ['appVer', 'topVer', 'loginVer'].forEach(id => {
    if ($(id)) $(id).onclick = openVersionHistory;
  });
  if ($('verClose')) $('verClose').onclick = closeVersionHistory;
  if ($('verSheet')) $('verSheet').onclick = e => { if (e.target === $('verSheet')) closeVersionHistory(); };
  if ($('checkOn')) $('checkOn').onclick = () => setChecksOn(true);
  if ($('checkOff')) $('checkOff').onclick = () => setChecksOn(false);

  $('diag').onclick = async () => {
    const info = JSON.stringify({ v: 2, at: new Date().toISOString(), checksOn, lastCheckSlot, outlook: (data || {}).outlook, stays: ((data || {}).stays || []).length, days: ((data || {}).days || []).filter(d => d.status).length, payouts: ((data || {}).payouts || []).map(p => ({ doc: p.document, links: p.links })), diag }, null, 1);
    try { await navigator.clipboard.writeText(info); $('diagMsg').textContent = t('copied'); }
    catch (e) { $('diagOut').value = info; $('diagOut').classList.remove('hide'); $('diagMsg').textContent = t('copyManual'); }
  };
  async function readLocalVersion() {
    try {
      const r = await fetch('version.json', { cache: 'no-store' });
      const j = await r.json();
      if (j && j.version) localVersion = j.version;
    } catch (e) {}
    if (localVersion === '0.0.0') {
      const AppP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (AppP && AppP.getInfo) {
        try {
          const info = await AppP.getInfo();
          if (info && info.version) localVersion = info.version;
        } catch (e) {}
      }
    }
    const label = t('version') + ' ' + localVersion;
    if ($('appVer')) $('appVer').textContent = label;
    if ($('topVer')) $('topVer').textContent = label;
    if ($('loginVer')) $('loginVer').textContent = label;
    if ($('verSheet') && !$('verSheet').classList.contains('hide')) renderVersionHistory();
  }
  function renderVersionHistory() {
    const box = $('verList');
    if (!box || !window.CHANGELOG) return;
    box.innerHTML = CHANGELOG.list(lang).map(entry =>
      `<article class="veritem"><b>${esc(entry.version)}</b><p>${esc(entry.text)}</p></article>`
    ).join('');
  }
  function openVersionHistory() {
    renderVersionHistory();
    if ($('verSheet')) $('verSheet').classList.remove('hide');
  }
  function closeVersionHistory() {
    if ($('verSheet')) $('verSheet').classList.add('hide');
  }

  async function githubJson(url) {
    const r = await fetch(url, { headers: GH_HEADERS });
    if (!r.ok) return null;
    return r.json();
  }

  async function remoteVersion() {
    const found = [];
    const rolling = await githubJson(ROLLING);
    if (rolling) {
      const asset = (rolling.assets || []).find(a => a.name === 'version.json');
      if (asset && asset.browser_download_url) {
        try {
          const vr = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'CitygateP111' } });
          if (vr.ok) {
            const j = await vr.json();
            if (j && j.version) found.push(j.version);
          }
        } catch (e) {}
      }
      const named = /(\d+\.\d+\.\d+)/.exec(rolling.name || '') || /(\d+\.\d+\.\d+)/.exec(rolling.body || '');
      if (named) found.push(named[1]);
    }
    const list = await githubJson(RELEASE_LIST);
    if (Array.isArray(list)) list.forEach(rel => {
      if (!rel || rel.draft || rel.prerelease) return;
      if (/^v\d+\.\d+\.\d+$/.test(rel.tag_name || '')) found.push(rel.tag_name.slice(1));
    });
    if (!found.length) {
      const latest = await githubJson(RELEASES);
      if (latest && /^v\d+\.\d+\.\d+$/.test(latest.tag_name || '')) found.push(latest.tag_name.slice(1));
    }
    return UPDATE.newest(found);
  }

  async function checkUpdate() {
    await readLocalVersion();
    try {
      const remote = await remoteVersion();
      if (!remote || !UPDATE.isNewer(remote, localVersion)) return;
      pendingUpdate = { version: remote, apk: APK_URL };
      $('updText').textContent = 'Sizin: v' + localVersion + ' · Güncel: v' + remote;
      $('updBar').classList.remove('hide');
      if (isNative && window.Capacitor.getPlatform() === 'android') installUpdate();
    } catch (e) {}
  }

  let updateBusy = false;
  async function installUpdate() {
    const platform = window.Capacitor && window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : 'web';
    if (platform === 'ios') {
      window.open('https://github.com/alid67-git/CityGate-House-Rent/releases/latest', '_blank');
      return;
    }
    if (updateBusy) return;
    const P = window.Capacitor && window.Capacitor.Plugins;
    const installer = P && P.ApkInstaller;
    $('updGo').disabled = true;
    try {
      if (!installer || !P.Filesystem || !P.Filesystem.downloadFile) {
        $('updText').textContent = 'Bu sürüm uygulama içinden kuramıyor. Bağlantıyı Chrome’da aç: ' + APK_URL;
        if (P && P.Browser && P.Browser.open) await P.Browser.open({ url: APK_URL });
        return;
      }
      const can = await installer.canInstallPackages();
      if (can && can.value === false) {
        await installer.openInstallSettings();
        $('updText').textContent = 'Bilinmeyen uygulamalar iznini açıp tekrar Güncelle’ye basın.';
        return;
      }
      updateBusy = true;
      $('updGo').textContent = 'İndiriliyor…';
      $('updText').textContent = 'Güncelleme indiriliyor…';
      let handle = null;
      if (P.Filesystem.addListener) {
        handle = await P.Filesystem.addListener('progress', st => {
          if (!st || !st.contentLength) return;
          const pct = Math.max(0, Math.min(100, Math.floor(st.bytes * 100 / st.contentLength)));
          $('updText').textContent = 'Güncelleme indiriliyor… %' + pct;
        });
      }
      const dl = await P.Filesystem.downloadFile({ url: APK_URL, path: 'CitygateP111.apk', directory: 'DATA', progress: true });
      if (handle && handle.remove) await handle.remove();
      const info = await P.Filesystem.stat({ path: 'CitygateP111.apk', directory: 'DATA' });
      if (!info || info.size < 1024) throw new Error('İndirilen dosya boş.');
      const file = await P.Filesystem.readFile({ path: 'CitygateP111.apk', directory: 'DATA' });
      const head = String(file && file.data || '').slice(0, 8);
      if (head.indexOf('UEsDB') !== 0) throw new Error('İndirilen dosya geçerli bir APK değil.');
      const path = dl.path || (await P.Filesystem.getUri({ path: 'CitygateP111.apk', directory: 'DATA' })).uri;
      $('updText').textContent = 'Kurulum ekranı açılıyor.';
      await installer.installApk({ path });
      const AppExit = P.App;
      setTimeout(() => { try { if (AppExit && AppExit.exitApp) AppExit.exitApp(); } catch (e) {} }, 700);
    } catch (e) {
      $('updText').textContent = (e && e.message) ? e.message : 'Güncelleme inmedi. Tekrar Güncelle’ye basın.';
    } finally {
      updateBusy = false;
      $('updGo').disabled = false;
      $('updGo').textContent = 'Güncelle';
    }
  }

  const AppP = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (AppP) AppP.addListener('appStateChange', st => {
    if (st.isActive) checkUpdate();
    if (st.isActive) armCheckTimer();
    if (st.isActive && creds && checksOn && SCHEDULE.isDue(Date.now(), lastCheckSlot)) refresh();
    else if (st.isActive && creds && (!data || Date.now() - data.fetchedAt > 10 * 60 * 1000)) refresh();
  });
  if (LN && LN.addListener) {
    LN.addListener('localNotificationReceived', ev => {
      const note = ev && (ev.notification || ev);
      const id = note && note.id;
      if (SCHEDULE.reminderIds.indexOf(id) >= 0) runDueCheck();
    });
    LN.addListener('localNotificationActionPerformed', ev => {
      const id = ev && ev.notification && ev.notification.id;
      if (SCHEDULE.reminderIds.indexOf(id) >= 0) runDueCheck();
    });
  }
  $('updGo').onclick = installUpdate;
  window.addEventListener('online', () => { if (creds && isNative) refresh(); });
  window.addEventListener('offline', () => {
    if (data) { render(); show('app'); }
  });

  (async function boot() {
    checkUpdate();
    lang = I18N.norm(await store.get('lang'));
    try { moduleLayout = LAYOUT.normalize(JSON.parse((await store.get('moduleLayout')) || 'null')); } catch (e) { moduleLayout = LAYOUT.normalize(null); }
    checksOn = (await store.get('stayChecks')) !== '0';
    lastCheckSlot = Number(await store.get('lastCheckSlot')) || 0;
    applyI18n();
    applyModuleLayout();
    try {
      const savedHistory = JSON.parse((await store.get('history')) || '[]') || [];
      history = BACKUP.dedupeHistory(savedHistory);
      if (history.length !== savedHistory.length) await store.set('history', JSON.stringify(history));
    } catch (e) { history = []; }
    try { pdfSaved = JSON.parse((await store.get('pdfSaved')) || '{}') || {}; } catch (e) { pdfSaved = {}; }
    try { backupMeta = JSON.parse((await store.get('backupMeta')) || 'null'); } catch (e) { backupMeta = null; }
    const u = await store.get('user'), p = await store.get('pass');
    if (u) $('u').value = u;
    if (u && p) { creds = { u, p }; $('rem').checked = true; }
    syncCheckUi();
    await syncReminders();
    armCheckTimer();
    try { data = JSON.parse((await store.get('cache')) || 'null'); } catch (e) { data = null; }
    if (data && !backupMeta) backupMeta = BACKUP.snapshotMeta(data);
    try { ledgers = LEDGER.mergeLedgers(JSON.parse((await store.get('ledger')) || 'null')); } catch (e) { ledgers = LEDGER.mergeLedgers(null); }
    ledgerYear = 2026;
    ledger = ledgers[2026];
    if (data) { render(); show('app'); }
    if (deviceOffline()) {
      if (!data) {
        show('login');
        $('lerr').textContent = t('offlineNeedFirst');
      }
      return;
    }
    if (creds && isNative) refresh();
    else armCheckTimer();
  })();
})();
