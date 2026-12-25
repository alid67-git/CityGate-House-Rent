// Device backup helpers: snapshot meta, booking history diff, offline labels.
(function (root) {
  function staySnapshot(s) {
    if (!s) return null;
    return {
      checkin: s.checkin || '',
      checkout: s.checkout || '',
      nights: s.nights || 0,
      total: Math.round(Number(s.total) || 0),
      kind: s.kind || 'guest'
    };
  }

  function stayKey(s) {
    const x = staySnapshot(s);
    return x ? [x.checkin, x.checkout, x.nights, x.total, x.kind].join('|') : '';
  }

  function payoutMonths(payouts) {
    const months = [];
    const seen = {};
    (payouts || []).forEach(p => {
      const raw = String((p && (p.start || p.end || p.sent)) || '');
      let label = '';
      const iso = /^(\d{4})-(\d{2})/.exec(raw);
      if (iso) label = iso[1] + '-' + iso[2];
      else {
        const dmy = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/.exec(raw);
        if (dmy) label = dmy[3] + '-' + String(dmy[2]).padStart(2, '0');
      }
      if (!label && p && p.document) label = String(p.document).slice(0, 40);
      if (label && !seen[label]) { seen[label] = true; months.push(label); }
    });
    return months;
  }

  function snapshotMeta(data) {
    const d = data || {};
    return {
      savedAt: d.fetchedAt || Date.now(),
      property: d.property || '',
      stays: (d.stays || []).length,
      days: (d.days || []).filter(x => x && x.status).length,
      payouts: (d.payouts || []).length,
      payoutMonths: payoutMonths(d.payouts)
    };
  }

  function addDays(iso, n) {
    const p = String(iso || '').split('-').map(Number);
    if (p.length < 3 || !p[0]) return '';
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return d.toISOString().slice(0, 10);
  }

  function dayMap(pull) {
    if (!pull || !Array.isArray(pull.days) || !pull.days.length) return null;
    const map = {};
    pull.days.forEach(d => { if (d && d.date) map[d.date] = true; });
    return map;
  }

  function stayCovered(stay, days) {
    if (!days) return true;
    if (!stay || !stay.checkin) return false;
    const end = stay.checkout || addDays(stay.checkin, stay.nights || 1);
    if (!end) return false;
    let cursor = stay.checkin;
    let guard = 0;
    while (cursor && cursor !== end && guard++ < 400) {
      if (!days[cursor]) return false;
      cursor = addDays(cursor, 1);
    }
    return cursor === end;
  }

  function diffStays(prev, next) {
    const events = [];
    if (!prev || !next || !prev.calendarOk || !next.calendarOk) return events;
    const at = Date.now();
    const covered = dayMap(next);
    const oldMap = {};
    (prev.stays || []).forEach(s => { if (s && s.checkin && !s.fromBefore) oldMap[s.checkin] = staySnapshot(s); });
    const newMap = {};
    (next.stays || []).forEach(s => { if (s && s.checkin && !s.fromBefore) newMap[s.checkin] = staySnapshot(s); });
    Object.keys(newMap).forEach(k => {
      if (!stayCovered(newMap[k], covered)) return;
      if (!oldMap[k]) events.push({ type: 'new', at, stay: newMap[k] });
      else if (stayKey(oldMap[k]) !== stayKey(newMap[k]) && stayCovered(oldMap[k], covered)) events.push({ type: 'changed', at, before: oldMap[k], stay: newMap[k] });
    });
    Object.keys(oldMap).forEach(k => {
      if (!newMap[k] && stayCovered(oldMap[k], covered)) events.push({ type: 'removed', at, stay: oldMap[k] });
    });
    return events;
  }

  function mergeHistory(existing, events, limit) {
    return (events || []).concat(existing || []).slice(0, limit || 100);
  }

  function eventStamp(ev) {
    const at = Number(ev && ev.at) || 0;
    return Math.floor(at / 60000);
  }

  function historyKey(ev) {
    const stay = stayKey(ev && ev.stay);
    const before = ev && ev.before ? stayKey(ev.before) : '';
    return [ev && ev.type || '', eventStamp(ev), stay, before].join('|');
  }

  function dedupeHistory(list) {
    const seen = {};
    const out = [];
    (list || []).forEach(ev => {
      if (!ev) return;
      const key = historyKey(ev);
      if (seen[key]) return;
      seen[key] = true;
      out.push(ev);
    });
    return out;
  }

  function eventYear(ev) {
    return String(new Date(Number(ev && ev.at) || Date.now()).getFullYear());
  }

  function historyYears(list) {
    const years = [];
    dedupeHistory(list).forEach(ev => {
      const year = eventYear(ev);
      if (years.indexOf(year) < 0) years.push(year);
    });
    return years.sort((a, b) => Number(b) - Number(a));
  }

  function historyForYear(list, year) {
    return dedupeHistory(list).filter(ev => eventYear(ev) === String(year));
  }

  function pdfKey(payout) {
    const p = payout || {};
    const link = (p.links && p.links[0]) || '';
    const raw = [p.document || '', p.start || '', p.end || '', link].join('|');
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'r' + (h >>> 0).toString(16);
  }

  const api = { staySnapshot, stayKey, payoutMonths, snapshotMeta, diffStays, mergeHistory, dedupeHistory, historyYears, historyForYear, pdfKey };
  if (typeof module !== 'undefined') module.exports = api; else root.BACKUP = api;
})(this);
