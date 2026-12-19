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
      out.push({ property: c[ix.prop] || '', document: c[ix.doc] || '', start: c[ix.start] || '', end: c[ix.end] || '', sent: c[ix.sent] || '', payment: c[ix.pay] || '', amount: num(c[ix.pay]) });
    });
    return out;
  }

  const api = { num, isLoginPage, loginFields, parsePerformance, parsePayouts };
  if (typeof module !== 'undefined') module.exports = api; else root.CM = api;
})(this);
