// Club Miracle owner portal HTML parsers. Pure functions: (html string, DOMParser) -> data.
(function (root) {
  const num = s => {
    const v = parseFloat(String(s || '').replace(/[^\d.\-]/g, ''));
    return isNaN(v) ? 0 : v;
  };
  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const doc = (html, P) => new (P || DOMParser)().parseFromString(html, 'text/html');

  function isLoginPage(html) {
    return /id=["']loginform["']/.test(html) && !/external-user\/logout/.test(html);
  }

  function loginFields(html, P) {
    const d = doc(html, P);
    const f = d.querySelector('#loginform') || d.querySelector('form');
    if (!f) throw new Error('Giriş formu bulunamadı');
    const fields = {};
    f.querySelectorAll('input[type=hidden]').forEach(i => { if (i.name) fields[i.name] = i.value || ''; });
    return { action: f.getAttribute('action') || '/VM/Owner', fields };
  }

  // Walks h4 headings and tables in document order and pairs each table with the last heading.
  function headedTables(d) {
    const out = [];
    let h = '';
    d.querySelectorAll('h4, h5, table').forEach(el => {
      if (el.tagName === 'TABLE') out.push({ heading: h, table: el });
      else if (el.tagName === 'H4') h = txt(el);
    });
    return out;
  }

  function yearRows(table) {
    const years = {};
    [...table.rows].forEach(r => {
      const c = [...r.cells].map(txt);
      if (/^\d{4}$/.test(c[0])) years[c[0]] = { months: c.slice(1, 13).map(num), year: num(c[13]) };
    });
    return years;
  }

  function parsePerformance(html, P) {
    const d = doc(html, P);
    const res = { property: '', outlook: [], revenue: {}, adr: {}, occupancy: {} };
    const sel = d.querySelector('select option[selected]') || d.querySelector('select option');
    res.property = txt(sel);
    res.propertyId = sel ? String(sel.getAttribute('value') || '').trim() : '';
    let revSeen = 0;
    headedTables(d).forEach(({ heading, table }) => {
      const hl = heading.toLowerCase();
      if (hl.startsWith('outlook')) {
        const head = [...table.rows[0].cells].map(txt);
        const rows = {};
        [...table.rows].slice(1).forEach(r => {
          const c = [...r.cells].map(txt);
          rows[c[0].toLowerCase()] = c.slice(1);
        });
        const pick = k => rows[Object.keys(rows).find(x => x.startsWith(k))] || [];
        const nights = pick('nights'), occ = pick('occupancy'), rev = pick('revenue'), net = pick('net');
        head.slice(1).forEach((label, i) => {
          res.outlook.push({ label, nights: num(nights[i]), occupancy: num(occ[i]), revenue: num(rev[i]), net: num(net[i]) });
        });
      } else if (hl.startsWith('rental revenue')) {
        if (revSeen++ === 0) res.revenue = yearRows(table);
        else res.adr = yearRows(table);
      } else if (hl.startsWith('occupancy')) {
        res.occupancy = yearRows(table);
      }
    });
    return res;
  }

  function headerIndex(head, names) {
    for (const name of names) {
      const i = head.findIndex(h => h === name || h.startsWith(name + ' ') || h.split(/[^a-z0-9]+/).includes(name));
      if (i >= 0) return i;
    }
    return -1;
  }

  function rowLinks(r) {
    const links = [...r.querySelectorAll('a[href], [data-url], [data-href], [onclick]')].map(el => {
      const direct = el.getAttribute('href') || el.getAttribute('data-url') || el.getAttribute('data-href') || '';
      if (direct) return direct;
      const click = el.getAttribute('onclick') || '';
      const m = /['"]([^'"]+\.pdf[^'"]*|\/VM\/[^'"]+)['"]/i.exec(click);
      return m ? m[1] : '';
    }).filter(h => h && !/^(#|javascript:)/i.test(h));
    return [...new Set(links)];
  }

  const PAY_DATE = /\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}/;

  function payoutFromRow(r, ix) {
    if (!r || r.cells.length < 2) return null;
    const c = [...r.cells].map(txt);
    const joined = c.join(' ');
    if (/document name|property/i.test(joined) && /payment|amount/i.test(joined) && !PAY_DATE.test(joined) && !/\d[\d,]*\.\d{2}/.test(joined)) return null;
    const links = rowLinks(r);
    const payText = ix && ix.pay >= 0 ? c[ix.pay] : (c.find(x => /\d/.test(x) && /[\d,]+\.\d{2}/.test(x)) || '');
    const dates = c.filter(x => PAY_DATE.test(x));
    if (!payText && !links.length && !(ix && ix.doc >= 0 && c[ix.doc]) && !(dates.length && /\d/.test(joined))) return null;
    if (!payText && !links.length && !dates.length) return null;
    return {
      property: ix && ix.prop >= 0 ? c[ix.prop] || '' : '',
      document: ix && ix.doc >= 0 ? c[ix.doc] || '' : (c.find(x => x && !PAY_DATE.test(x) && !/^[\d,.\s฿]+$/.test(x)) || ''),
      start: ix && ix.start >= 0 ? c[ix.start] || '' : (dates[0] || ''),
      end: ix && ix.end >= 0 ? c[ix.end] || '' : (dates[1] || ''),
      sent: ix && ix.sent >= 0 ? c[ix.sent] || '' : (dates[2] || ''),
      payment: payText || '',
      amount: num(payText),
      links
    };
  }

  function parsePayouts(html, P) {
    const d = doc(html, P);
    const tables = [...d.querySelectorAll('table')];
    const t = tables.find(tb => tb.classList && tb.classList.contains('payment-report-v2-table'))
      || tables.find(tb => tb.rows[0] && /document|payment|payout|report|amount/i.test(txt(tb.rows[0])));
    const out = [];
    if (t && t.rows.length) {
      const headRow = t.tHead && t.tHead.rows[0] ? t.tHead.rows[0] : t.rows[0];
      const head = [...headRow.cells].map(c => txt(c).toLowerCase());
      const ix = {
        prop: headerIndex(head, ['property', 'villa', 'unit']),
        doc: headerIndex(head, ['document name', 'document', 'report', 'statement']),
        start: headerIndex(head, ['start', 'from', 'period start']),
        end: headerIndex(head, ['end', 'to', 'period end']),
        sent: headerIndex(head, ['sent', 'issued', 'date']),
        pay: headerIndex(head, ['payment', 'amount', 'net', 'paid', 'total'])
      };
      const body = t.tBodies[0] ? [...t.tBodies[0].rows] : [...t.rows].slice(1);
      body.forEach(r => {
        if (r.cells.length < 3) return;
        const row = payoutFromRow(r, ix);
        if (row) out.push(row);
      });
    }
    if (out.length) return out;
    tables.forEach(tb => {
      const body = tb.tBodies[0] ? [...tb.tBodies[0].rows] : [...tb.rows].slice(1);
      body.forEach(r => {
        const row = payoutFromRow(r, null);
        if (row && (row.links.length || (row.amount && (row.start || row.document)))) out.push(row);
      });
    });
    return out;
  }

  // Payment rows may arrive as HTML or as a DataTables JSON payload.
  function parsePayoutPayload(text, P) {
    const fromHtml = parsePayouts(text, P);
    if (fromHtml.length) return fromHtml;
    let j;
    try { j = JSON.parse(text); } catch (e) { return []; }
    const rows = Array.isArray(j) ? j : (j && (j.data || j.result || j.rows || j.aaData)) || [];
    if (!Array.isArray(rows)) return [];
    return rows.map(r => {
      if (Array.isArray(r)) {
        const cells = r.map(x => String(x == null ? '' : x).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        const dates = cells.filter(x => PAY_DATE.test(x));
        const payText = cells.find(x => /[\d,]+\.\d{2}/.test(x)) || '';
        const links = r.map(x => { const m = /href=["']([^"']+)["']/i.exec(String(x || '')); return m ? m[1] : ''; }).filter(Boolean);
        if (!payText && !links.length) return null;
        return { property: cells[0] || '', document: cells[1] || '', start: dates[0] || '', end: dates[1] || '', sent: dates[2] || '', payment: payText, amount: num(payText), links };
      }
      if (!r || typeof r !== 'object') return null;
      const payText = String(r.payment || r.amount || r.net || r.total || '');
      const links = [r.pdf, r.link, r.url, r.file].filter(x => typeof x === 'string' && x);
      if (!payText && !links.length && !r.document && !r.document_name) return null;
      return {
        property: String(r.property || r.villa || ''),
        document: String(r.document || r.document_name || r.report || ''),
        start: String(r.start || r.start_date || r.from || ''),
        end: String(r.end || r.end_date || r.to || ''),
        sent: String(r.sent || r.sent_date || r.date || ''),
        payment: payText,
        amount: num(payText),
        links
      };
    }).filter(Boolean);
  }

  function payoutDiag(html, P) {
    const d = doc(String(html || ''), P);
    const flat = String(html || '').replace(/\s+/g, ' ');
    const at = flat.search(/<table/i);
    const tables = [...d.querySelectorAll('table')].slice(0, 6).map(t => ({
      cls: t.className || '',
      rows: t.rows.length,
      headers: t.rows[0] ? [...t.rows[0].cells].map(txt).slice(0, 10) : []
    }));
    const scripts = [...d.querySelectorAll('script')].map(s => s.textContent || '').join('\n');
    const srcs = [...d.querySelectorAll('script[src]')].map(s => s.getAttribute('src') || '').filter(Boolean).slice(0, 12);
    const blob = scripts + '\n' + String(html || '');
    const urls = [...new Set([
      ...[...blob.matchAll(/(?:url|ajax)\s*[:(]\s*['"]([^'"]+)['"]/g)].map(m => m[1]),
      ...[...blob.matchAll(/['"]((?:https?:\/\/[^'"]+)?\/VM\/[^'"]+)['"]/g)].map(m => m[1])
    ])].filter(u => /payment|payout|report|villa/i.test(u)).slice(0, 10);
    const mark = blob.search(/\.DataTable\s*\(|zero_config|payment-report|getBusinessUnitVilla/i);
    const hint = mark >= 0 ? blob.slice(Math.max(0, mark - 80), mark + 1400).replace(/\s+/g, ' ') : '';
    return { login: isLoginPage(html), hasTable: at >= 0, tables, urls, srcs, hint, tableUrl: payoutTableUrl(blob), sample: flat.slice(at >= 0 ? at : 0, (at >= 0 ? at : 0) + 1500) };
  }

  function payoutTableUrl(html) {
    const blob = String(html || '');
    const at = blob.search(/\$\(\s*['"]#zero_config['"]\s*\)\.DataTable|\.DataTable\s*\(/);
    const slice = at >= 0 ? blob.slice(at, at + 1800) : '';
    const m = /(?:ajax|url)\s*:\s*(?:\{[\s\S]{0,240}?url\s*:\s*)?['"]([^'"]+)['"]/.exec(slice);
    return m ? m[1] : '';
  }

  // ---- booking calendar ----
  const RANGE = /\d{2}-\d{2}-\d{4}\/\d{2}-\d{2}-\d{4}/;

  function csrfToken(d, html) {
    const m = d.querySelector('meta[name=csrfToken], meta[name=csrf-token], meta[name="_csrfToken"]');
    if (m && m.getAttribute('content')) return m.getAttribute('content');
    const i = d.querySelector('input[name=_csrfToken]');
    if (i && (i.getAttribute('value') || i.value)) return i.getAttribute('value') || i.value;
    const src = String(html || '') + '\n' + [...d.querySelectorAll('script')].map(s => s.textContent).join('\n');
    const js = /(?:var|let|const)\s+csrfToken\s*=\s*["']([^"']+)["']/.exec(src) || /csrfToken\s*=\s*["']([^"']+)["']/.exec(src);
    return js ? js[1] : '';
  }
  function fieldValue(el) {
    if (!el) return '';
    if (el.tagName === 'SELECT') { const o = el.querySelector('option[selected]') || el.options[0]; return o ? (o.getAttribute('value') ?? o.textContent) : ''; }
    return el.getAttribute('value') || el.value || '';
  }
  function serializeForm(f) {
    const out = {};
    f.querySelectorAll('input[name], select[name], textarea[name]').forEach(e => {
      if ((e.type === 'checkbox' || e.type === 'radio') && !e.hasAttribute('checked')) return;
      out[e.name] = fieldValue(e);
    });
    return out;
  }

  function safeCalendarUrl(raw) {
    let url = String(raw || '').trim();
    if (!url || /[\s(){};]/.test(url)) return '';
    if (/^https?:/i.test(url)) url = url.replace(/^https?:\/\/[^/]+/i, '');
    if (!url.startsWith('/')) url = '/VM/' + url.replace(/^(\.\/)+/, '');
    return /^\/[A-Za-z0-9_./?-]+$/.test(url) ? url : '';
  }

  function functionBody(script, name) {
    const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(script);
    if (!m) return '';
    const start = script.indexOf('{', m.index);
    if (start < 0) return '';
    let depth = 0;
    for (let i = start; i < script.length; i++) {
      if (script[i] === '{') depth++;
      else if (script[i] === '}') { depth--; if (!depth) return script.slice(start, i + 1); }
    }
    return script.slice(start, start + 4000);
  }

  // Reads the calendar page and works out how its AJAX call to getVillaBookingDetail is made.
  function calendarConfig(html, P) {
    const d = doc(html, P);
    const token = csrfToken(d, html);
    const script = [...d.querySelectorAll('script')].map(s => s.textContent).find(t => /getVillaBookingDetail/.test(t)) || '';
    const fn = functionBody(script, 'getVillaBookingDetail');
    const at = script.search(/function\s+getVillaBookingDetail/);
    const snip = fn || (at >= 0 ? script.slice(at, at + 2500) : script.slice(0, 1500));
    const um = /(?:url\s*:\s*|\$\.(?:post|get|ajax)\s*\(\s*)["']([^"']+)["']/.exec(fn || '');
    const url = safeCalendarUrl(um && um[1]) || '/VM/external-user/getVillaBookingDetail';
    const fields = {};
    const dm = /data\s*:\s*(\{[\s\S]*?\})/.exec(fn || '');
    if (dm) {
      const body = dm[1];
      const ser = /\$\(\s*["'`]([^"'`]+)["'`]\s*\)\s*\.serialize/.exec(body);
      if (ser) { const f = d.querySelector(ser[1]); if (f) Object.assign(fields, serializeForm(f)); }
      else {
        const re = /["']?([\w$]+)["']?\s*:\s*([^,}\n]+)/g; let m;
        while ((m = re.exec(body))) {
          const key = m[1], val = m[2].trim();
          const sel = /\$\(\s*["'`]([^"'`]+)["'`]\s*\)/.exec(val);
          if (/csrf/i.test(key) || /csrf/i.test(val)) fields[key] = token;
          else if (sel) { const el = d.querySelector(sel[1]); fields[key] = el ? fieldValue(el) : ''; }
          else if (/^["'`]/.test(val)) fields[key] = val.replace(/^["'`]|["'`]$/g, '');
          else fields[key] = '';
        }
      }
    }
    d.querySelectorAll('input[name], select[name]').forEach(e => {
      if (/password|username/i.test(e.name)) return;
      if (fields[e.name] == null || fields[e.name] === '') fields[e.name] = fieldValue(e);
    });
    if (token && fields._csrfToken == null) fields._csrfToken = token;
    const villaEl = d.querySelector('#villa, select[name=villa], select[name=villa_id], input[name=villa_id]');
    const villaId = usableVillaId(fields.villa_id) || usableVillaId(villaEl ? fieldValue(villaEl) : '') || villaIdFrom(html, P);
    if (villaId) fields.villa_id = villaId;
    const rangeKey = Object.keys(fields).find(k => RANGE.test(fields[k] || '')) || (Object.prototype.hasOwnProperty.call(fields, 'date_range') ? 'date_range' : null);
    const monthKey = Object.keys(fields).find(k => /^(mm|month)$/i.test(k)) || null;
    const yearKey = Object.keys(fields).find(k => /^(yyyy|year)$/i.test(k)) || null;
    const calls = [];
    const callRe = /getVillaBookingDetail\s*\(([^)]*)\)/g; let call;
    while ((call = callRe.exec(script))) {
      const before = script.slice(Math.max(0, call.index - 16), call.index);
      if (!/function\s+$/.test(before)) calls.push(call[0]);
    }
    const pickerAt = script.search(/lastDay|firstDay|daterangepicker|datepicker\s*\(|date_range/);
    const hint = [
      calls.slice(0, 6).join('\n'),
      pickerAt >= 0 ? script.slice(Math.max(0, pickerAt - 180), pickerAt + 420) : ''
    ].filter(Boolean).join('\n---\n').slice(0, 1800);
    return { url, fields, rangeKey, monthKey, yearKey, token, villaId, found: !!fn, snippet: snip.slice(0, 3000), hint };
  }

  function usableVillaId(v) {
    const s = String(v || '').trim();
    return /^[1-9]\d*$/.test(s) ? s : '';
  }

  function villaIdFrom(html, P, property) {
    const d = doc(html, P);
    const wanted = String(property || '').toLowerCase();
    const options = [...d.querySelectorAll('select option')].map(o => ({
      id: usableVillaId(o.getAttribute('value')),
      name: txt(o).toLowerCase(),
      selected: o.hasAttribute('selected')
    })).filter(o => o.id);
    const named = wanted && options.find(o => o.name && (o.name.includes(wanted) || wanted.includes(o.name)));
    if (named) return named.id;
    const selected = options.find(o => o.selected);
    if (selected) return selected.id;
    if (options.length === 1) return options[0].id;
    const sels = ['#villa', 'select[name=villa]', 'select[name=villa_id]', 'input[name=villa_id]', 'input[name=villa]'];
    for (const s of sels) {
      const el = d.querySelector(s);
      const v = usableVillaId(el ? fieldValue(el) : '');
      if (v) return v;
    }
    if (options[0]) return options[0].id;
    const m = /[?&]villa_id=([1-9]\d*)/i.exec(html) || /["']villa_id["']\s*[:=]\s*["']?([1-9]\d*)/i.exec(html);
    return m ? m[1] : '';
  }

  function villaIdFromPayload(text, property, P) {
    const raw = String(text || '').trim();
    if (raw.startsWith('<')) return villaIdFrom(raw, P, property);
    let data;
    try { data = JSON.parse(raw); } catch (e) { return villaIdFrom(raw, P, property); }
    const rows = [];
    (function walk(v) {
      if (!v) return;
      if (Array.isArray(v)) v.forEach(walk);
      else if (typeof v === 'object') {
        const id = usableVillaId(v.villa_id || v.villaId || v.id || v.value);
        const name = String(v.villa || v.name || v.property || v.label || v.villa_name || '');
        if (id) rows.push({ id, name: name.toLowerCase() });
        else Object.values(v).forEach(walk);
      }
    })(data);
    const wanted = String(property || '').toLowerCase();
    const named = wanted && rows.find(r => r.name && (r.name.includes(wanted) || wanted.includes(r.name)));
    if (named) return named.id;
    return rows.length === 1 ? rows[0].id : '';
  }

  // The bookings page asks for one month at a time. The live date-range text is filled in by the page script, so try the month fields first.
  function calendarAttempts(y, m) {
    const last = new Date(y, m, 0).getDate();
    const mm = pad(m), dd = pad(last);
    return [
      { label: 'month', month: String(m), year: String(y), date_range: '' },
      { label: 'dmy-slash', month: String(m), year: String(y), date_range: `01/${mm}/${y} - ${dd}/${mm}/${y}` },
      { label: 'mdy-slash', month: String(m), year: String(y), date_range: `${mm}/01/${y} - ${mm}/${dd}/${y}` },
      { label: 'dmy-dash', month: String(m), year: String(y), date_range: `01-${mm}-${y} - ${dd}-${mm}-${y}` },
      { label: 'iso', month: String(m), year: String(y), date_range: `${y}-${mm}-01 - ${y}-${mm}-${dd}` },
      { label: 'dmy-pair', month: String(m), year: String(y), date_range: `01-${mm}-${y}/${dd}-${mm}-${y}` }
    ];
  }

  function portalError(text) {
    const raw = String(text || '');
    const h2 = /<h2>([^<]+)<\/h2>/i.exec(raw);
    const err = /<strong>\s*Error:\s*<\/strong>\s*([^<]+)/i.exec(raw);
    if (h2 || err) return [h2 && h2[1], err && err[1]].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    return raw.replace(/\s+/g, ' ').slice(0, 180);
  }

  function bookingJsonOk(text) {
    try {
      const j = JSON.parse(text);
      return !!(j && typeof j === 'object' && (j.response === 'success' || j.days_name || j.result));
    } catch (e) { return false; }
  }

  function rangeStartIso(range) {
    const m = /^(\d{2})-(\d{2})-(\d{4})\//.exec(range || '');
    return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  }

  const pad = n => String(n).padStart(2, '0');
  function monthRange(y, m) { // m: 1-12
    const last = new Date(y, m, 0).getDate();
    return `01-${pad(m)}-${y}/${last}-${pad(m)}-${y}`;
  }

  function tipOf(cell) {
    const attrs = ['title', 'data-original-title', 'data-bs-original-title', 'data-title', 'data-tooltip', 'data-content'];
    const nodes = [cell, ...cell.querySelectorAll('*')];
    for (const n of nodes) for (const a of attrs) { const v = n.getAttribute && n.getAttribute(a); if (v && /status|price/i.test(v)) return v; }
    return '';
  }

  function htmlFromResponse(text) {
    let html = text;
    try {
      const j = JSON.parse(text);
      const strs = [];
      (function walk(v) { if (typeof v === 'string') strs.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(j);
      html = strs.filter(s => /<t[dr]|owner-calendar/i.test(s)).join('') || text;
    } catch (e) {}
    if (/^\s*<tr/i.test(html)) html = '<table>' + html + '</table>';
    if (/owner-calendar/i.test(html) && !/<table/i.test(html)) html = '<table id="owner-calendar">' + html + '</table>';
    return html;
  }

  function addDays(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + n);
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  }

  function classStatus(cell) {
    const cls = ' ' + String(cell.className || '').toLowerCase() + ' ';
    const yellow = /\byellow/.test(cls);
    const red = /\bred\b/.test(cls) || /half-checked/.test(cls) || /checked-upper|checked-bottom/.test(cls);
    const checkOut = /half-checked-upper|checked-upper|red-checked-upper/.test(cls);
    const checkIn = /half-checked-bottom|checked-bottom|yellow-checked-bottom/.test(cls);
    const owner = yellow && !/\bred\b/.test(cls);
    if (checkOut && checkIn) return owner ? 'Owner check-out / check-in' : 'Check-out / check-in';
    if (checkIn) return owner ? 'Owner check-in' : 'Check-in';
    if (checkOut) return owner ? 'Owner check-out' : 'Check-out';
    if (/\byellow\b/.test(cls)) return 'Owner';
    if (/\bred\b/.test(cls)) return 'Booked';
    if (red) return 'Booked';
    return '';
  }

  function cellPrice(cell) {
    const tip = tipOf(cell) || cell.getAttribute('title') || cell.getAttribute('data-original-title') || '';
    const pr = /price\s*:\s*([\d.,]+)/i.exec(tip) || /([\d.,]+)\s*(?:thb|฿)/i.exec(tip);
    if (pr) return num(pr[1]);
    const text = txt(cell);
    if (/^\d[\d.,]*$/.test(text) && text.length > 2) return num(text);
    return 0;
  }

  function headerDays(table) {
    const rows = [...(table.tHead ? table.tHead.rows : table.rows)];
    let best = [];
    rows.forEach(r => {
      const labels = [...r.cells].map(txt);
      const days = labels.filter(x => /^\d{1,2}$/.test(x) || /^\d{1,2}[\/.\-]\d{1,2}/.test(x));
      if (days.length > best.length) best = labels;
    });
    return best;
  }

  function dayKeyIso(key) {
    const s = String(key || '');
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
    if (m) return m[3] + '-' + m[2] + '-' + m[1];
    const d = new Date(s);
    if (!isNaN(d.getTime()) && /\d/.test(s)) return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    return '';
  }

  function availabilityStatus(value) {
    const s = String(value || '').trim();
    if (!s || /^(empty|available|free|open)$/i.test(s)) return '';
    const fake = { className: s, querySelectorAll: () => [], getAttribute: () => null };
    const fromClass = classStatus(fake);
    if (fromClass) return fromClass;
    if (/check\s*-?\s*in|arrival/i.test(s)) return 'Check-in';
    if (/check\s*-?\s*out|departure/i.test(s)) return 'Check-out';
    if (/owner|yellow/i.test(s)) return 'Owner';
    if (/book|occup|reserv|guest|confirm|block|red/i.test(s)) return 'Booked';
    return s;
  }

  function cellFromJson(cell) {
    if (cell == null || cell === '') return { className: '', price: 0, status: '' };
    if (typeof cell === 'string' || typeof cell === 'number') {
      const cls = String(cell);
      return { className: cls, price: 0, status: availabilityStatus(cls) };
    }
    const availability = cell.availability || cell.status || cell.booking_status || cell.title || '';
    const cls = cell.class || cell.className || cell.cls || cell.status_class || availability || '';
    const price = num(cell.price || cell.rate || cell.amount || 0);
    let status = availabilityStatus(availability || cls);
    if (!status && price > 0) status = 'Booked';
    return { className: String(cls), price, status, availability: String(availability || '') };
  }

  // The bookings endpoint returns JSON; the portal page builds #owner-calendar in the browser.
  function parseBookingJson(text, property) {
    let res;
    try { res = JSON.parse(text); } catch (e) { return []; }
    if (!res || typeof res !== 'object') return [];
    if (res.response && res.response !== 'success') return [];
    const daysName = res.days_name || res.days || null;
    const result = res.result || res.data || null;
    if (!result) return [];
    const rows = Array.isArray(result) ? result : Object.values(result);
    const wanted = String(property || '').toLowerCase();
    const row = rows.find(r => wanted && String(r.villa || r.property || '').toLowerCase().includes(wanted)) || rows[0];
    if (!row) return [];
    const rowDates = row.dates && typeof row.dates === 'object' ? row.dates : null;
    const byIso = {};
    if (rowDates) Object.keys(rowDates).forEach(key => {
      const iso = dayKeyIso(key);
      if (iso) byIso[iso] = rowDates[key];
    });
    const keys = [];
    const seen = {};
    (daysName ? Object.keys(daysName) : []).concat(rowDates ? Object.keys(rowDates) : []).forEach(key => {
      const iso = dayKeyIso(key);
      if (iso && !seen[iso]) { seen[iso] = true; keys.push(iso); }
    });
    if (!keys.length) return [];
    return keys.map((date, i) => {
      const raw = byIso[date] != null ? byIso[date] : (row[date] != null ? row[date] : (row.days && row.days[date] != null ? row.days[date] : (row[i + 1] != null ? row[i + 1] : row[String(i + 1)])));
      const cell = cellFromJson(raw);
      const fake = { className: cell.className, querySelectorAll: () => [], getAttribute: () => null };
      const status = cell.status || classStatus(fake);
      return { date, status, price: cell.price, availability: cell.availability || '', tip: cell.className || cell.status, kind: /owner/i.test(status) ? 'owner' : (status ? 'guest' : '') };
    }).filter(x => x.date);
  }

  function bookingAvailabilities(text) {
    let res;
    try { res = JSON.parse(text); } catch (e) { return []; }
    const result = res && (res.result || res.data);
    const rows = Array.isArray(result) ? result : (result ? Object.values(result) : []);
    const found = new Set();
    rows.forEach(row => {
      const dates = row && row.dates && typeof row.dates === 'object' ? Object.values(row.dates) : [];
      dates.forEach(cell => {
        const v = cell && typeof cell === 'object' ? (cell.availability || cell.status || '') : cell;
        if (v != null && String(v) !== '') found.add(String(v));
      });
    });
    return [...found].slice(0, 12);
  }

  // Owner portal calendar: #owner-calendar, one column per day, colour classes for booked / half days.
  function parseOwnerCalendar(text, rangeStart, P) {
    const d = doc(htmlFromResponse(text), P);
    let table = d.querySelector('#owner-calendar');
    if (table && table.tagName !== 'TABLE') table = table.querySelector('table');
    if (!table) table = [...d.querySelectorAll('table')].find(t => t.querySelector('td.red, td.yellow, td.half-checked-upper, td.half-checked-bottom, td.gray-color'));
    if (!table || !table.rows) return [];
    const heads = headerDays(table);
    const bodyRows = [...(table.tBodies[0] ? table.tBodies[0].rows : table.rows)].filter(r => r.querySelector('td'));
    const row = bodyRows.find(r => [...r.cells].some(c => /red|yellow|half-checked|checked-/.test(c.className))) || bodyRows[0];
    if (!row) return [];
    const cells = [...row.cells];
    const labels = heads.filter(x => /^\d{1,2}$/.test(x) || /^\d{1,2}[\/.\-]/.test(x));
    let dayCells = cells.filter(c => !/gray-color/.test(c.className) && !/^(villa|property|unit)\b/i.test(txt(c)));
    if (labels.length && dayCells.length > labels.length) dayCells = dayCells.slice(dayCells.length - labels.length);
    else if (labels.length && cells.length > labels.length) dayCells = cells.slice(cells.length - labels.length);
    const count = labels.length || dayCells.length;
    const start = rangeStart || '';
    const out = [];
    for (let i = 0; i < count && i < dayCells.length; i++) {
      const cell = dayCells[i];
      let date = '';
      const label = labels[i] || '';
      const dm = /^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?$/.exec(label);
      if (dm && start) {
        const year = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : Number(start.slice(0, 4));
        date = `${year}-${pad(dm[2])}-${pad(dm[1])}`;
      } else if (start) date = addDays(start, i);
      else if (/^\d{1,2}$/.test(label)) date = label;
      const status = classStatus(cell) || ((/status\s*:/i.exec(tipOf(cell) || '') || [])[1] || '').trim();
      out.push({ date, status, price: cellPrice(cell), tip: tipOf(cell) || cell.className || '', kind: /owner/i.test(status) ? 'owner' : (status ? 'guest' : '') });
    }
    return out.filter(x => x.date);
  }

  // Parses the calendar response (HTML, or JSON holding HTML) into one entry per day.
  function parseCalendar(text, y, m, P, rangeStart) {
    const start = rangeStart || `${y}-${pad(m)}-01`;
    const owner = parseOwnerCalendar(text, start, P);
    if (owner.length) {
      const prefix = `${y}-${pad(m)}-`;
      const inMonth = owner.filter(x => x.date.startsWith(prefix));
      return inMonth.length ? inMonth : owner;
    }
    const d = doc(htmlFromResponse(text), P);
    const days = new Date(y, m, 0).getDate();
    const rows = [...d.querySelectorAll('tr')].filter(r => r.cells.length >= days && r.cells.length <= days + 2 && [...r.cells].some(c => tipOf(c) || c.className));
    const row = rows.find(r => r.querySelector('td')) || rows[0];
    const out = [];
    if (!row) return out;
    const cells = [...row.cells];
    const offset = cells.length - days;
    for (let i = 0; i < days; i++) {
      const c = cells[i + offset];
      const tip = c ? tipOf(c) : '';
      const st = /status\s*:\s*([^,]+)/i.exec(tip);
      const pr = /price\s*:\s*([\d.,]+)/i.exec(tip);
      const status = st ? st[1].trim() : (c ? classStatus(c) : '');
      out.push({ date: `${y}-${pad(m)}-${pad(i + 1)}`, status, price: pr ? num(pr[1]) : (c ? cellPrice(c) : 0), tip, kind: /owner/i.test(status) ? 'owner' : (status ? 'guest' : '') });
    }
    return out;
  }

  function occupiedNight(status) {
    const s = String(status || '').toLowerCase();
    if (!s) return false;
    const isOut = /check\s*-?\s*out/.test(s), isIn = /check\s*-?\s*in/.test(s);
    return !isOut || isIn;
  }

  // Groups day entries into stays: a stay runs from a check-in day up to (not including) its check-out day.
  // A missing calendar day ends the stay, so a gap between months cannot join two bookings.
  function staysFrom(dayList) {
    const stays = [];
    let cur = null;
    let prevDate = '';
    const close = (end) => { if (cur) { cur.checkout = end; stays.push(cur); cur = null; } };
    dayList.forEach((x, i) => {
      if (prevDate && addDays(prevDate, 1) !== x.date && cur) close(addDays(prevDate, 1));
      prevDate = x.date;
      const s = String(x.status || '').toLowerCase();
      const isIn = /check\s*-?\s*in/.test(s), isOut = /check\s*-?\s*out/.test(s);
      if (isOut) close(x.date);
      if (isIn || (!cur && occupiedNight(s))) {
        close(x.date);
        cur = { checkin: x.date, checkout: null, nights: 0, total: 0, status: x.status, kind: x.kind || (/owner/i.test(s) ? 'owner' : 'guest'), fromBefore: !isIn && i === 0 };
      }
      if (cur && occupiedNight(s)) { cur.nights++; cur.total += x.price || 0; }
      if (!s && cur) close(x.date);
    });
    if (cur) { cur.ongoing = true; stays.push(cur); }
    return stays;
  }

  const api = { num, isLoginPage, loginFields, parsePerformance, parsePayouts, parsePayoutPayload, payoutDiag, payoutTableUrl, calendarConfig, villaIdFrom, villaIdFromPayload, usableVillaId, calendarAttempts, portalError, bookingJsonOk, bookingAvailabilities, monthRange, rangeStartIso, parseCalendar, parseOwnerCalendar, parseBookingJson, staysFrom };
  if (typeof module !== 'undefined') module.exports = api; else root.CM = api;
})(this);
