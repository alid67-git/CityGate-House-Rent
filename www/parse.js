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

  function parsePayouts(html, P) {
    const d = doc(html, P);
    const t = [...d.querySelectorAll('table')].find(t => /document name/i.test(txt(t.rows[0])));
    if (!t) return [];
    const head = [...t.rows[0].cells].map(c => txt(c).toLowerCase());
    const col = k => head.findIndex(h => h.startsWith(k));
    const ix = { prop: col('property'), doc: col('document'), start: col('start'), end: col('end'), sent: col('sent'), pay: col('payment') };
    const out = [];
    (t.tBodies[0] ? [...t.tBodies[0].rows] : [...t.rows].slice(1)).forEach(r => {
      if (r.cells.length < 4) return;
      const c = [...r.cells].map(txt);
      if (/document name/i.test(c.join(' '))) return;
      const links = [...r.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h && !/^(#|javascript:)/i.test(h));
      out.push({ property: c[ix.prop] || '', document: c[ix.doc] || '', start: c[ix.start] || '', end: c[ix.end] || '', sent: c[ix.sent] || '', payment: c[ix.pay] || '', amount: num(c[ix.pay]), links });
    });
    return out;
  }

  // ---- booking calendar ----
  const RANGE = /\d{2}-\d{2}-\d{4}\/\d{2}-\d{2}-\d{4}/;

  function csrfToken(d) {
    const m = d.querySelector('meta[name=csrfToken], meta[name=csrf-token], meta[name="_csrfToken"]');
    if (m) return m.getAttribute('content') || '';
    const i = d.querySelector('input[name=_csrfToken]');
    return i ? i.value || '' : '';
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

  // Reads the calendar page and works out how its AJAX call to getVillaBookingDetail is made.
  function calendarConfig(html, P) {
    const d = doc(html, P);
    const token = csrfToken(d);
    const script = [...d.querySelectorAll('script')].map(s => s.textContent).find(t => /getVillaBookingDetail/.test(t)) || '';
    const at = script.search(/getVillaBookingDetail/);
    const snip = at >= 0 ? script.slice(Math.max(0, at - 2500), at + 2500) : '';
    const um = /["'`]([^"'`]*getVillaBookingDetail[^"'`]*)["'`]/.exec(snip);
    let url = um ? um[1] : '/VM/external-user/getVillaBookingDetail';
    if (/^https?:/i.test(url)) url = url.replace(/^https?:\/\/[^/]+/i, '');
    if (!url.startsWith('/')) url = '/VM/' + url.replace(/^(\.\/)+/, '');
    const fields = {};
    const after = at >= 0 ? script.slice(at, at + 2500) : '';
    const dm = /data\s*:\s*(\{[\s\S]*?\}|[^,\n]+)/.exec(after) || /data\s*:\s*(\{[\s\S]*?\}|[^,\n]+)/.exec(snip);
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
    if (!Object.keys(fields).length) {
      // Fallback: everything in the page's filter inputs.
      d.querySelectorAll('input[name], select[name]').forEach(e => { if (!/password|username/i.test(e.name)) fields[e.name] = fieldValue(e); });
    }
    const rangeKey = Object.keys(fields).find(k => RANGE.test(fields[k]));
    return { url, fields, rangeKey: rangeKey || null, token, found: at >= 0, snippet: snip.slice(0, 3000) };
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

  // Parses the calendar response (HTML, or JSON holding HTML) into one entry per day.
  function parseCalendar(text, y, m, P) {
    let html = text;
    try {
      const j = JSON.parse(text);
      const strs = [];
      (function walk(v) { if (typeof v === 'string') strs.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(j);
      html = strs.filter(s => /<t[dr]/i.test(s)).join('') || text;
    } catch (e) {}
    if (/^\s*<tr/i.test(html)) html = '<table>' + html + '</table>';
    const d = doc(html, P);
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
      out.push({ date: `${y}-${pad(m)}-${pad(i + 1)}`, status: st ? st[1].trim() : '', price: pr ? num(pr[1]) : 0, tip });
    }
    return out;
  }

  // Groups day entries into stays: a stay runs from a check-in day up to (not including) its check-out day.
  function staysFrom(dayList) {
    const stays = [];
    let cur = null;
    const close = (end) => { if (cur) { cur.checkout = end; stays.push(cur); cur = null; } };
    dayList.forEach((x, i) => {
      const s = x.status.toLowerCase();
      const isIn = /check\s*-?\s*in/.test(s), isOut = /check\s*-?\s*out/.test(s);
      if (isOut) close(x.date);
      if (isIn || (!cur && s && !isOut)) {
        close(x.date);
        cur = { checkin: x.date, checkout: null, nights: 0, total: 0, status: x.status, fromBefore: !isIn && i === 0 };
      }
      if (cur && s && (!isOut || isIn)) { cur.nights++; cur.total += x.price; }
      if (!s && cur) close(x.date);
    });
    if (cur) { cur.ongoing = true; stays.push(cur); }
    return stays;
  }

  const api = { num, isLoginPage, loginFields, parsePerformance, parsePayouts, calendarConfig, monthRange, parseCalendar, staysFrom };
  if (typeof module !== 'undefined') module.exports = api; else root.CM = api;
})(this);
