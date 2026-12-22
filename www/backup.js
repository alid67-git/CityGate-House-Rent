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

  function diffStays(prev, next) {
    const events = [];
    if (!prev || !next || !prev.calendarOk || !next.calendarOk) return events;
    const at = Date.now();
    const oldMap = {};
    (prev.stays || []).forEach(s => { if (s && s.checkin && !s.fromBefore) oldMap[s.checkin] = staySnapshot(s); });
    const newMap = {};
    (next.stays || []).forEach(s => { if (s && s.checkin && !s.fromBefore) newMap[s.checkin] = staySnapshot(s); });
    Object.keys(newMap).forEach(k => {
      if (!oldMap[k]) events.push({ type: 'new', at, stay: newMap[k] });
      else if (stayKey(oldMap[k]) !== stayKey(newMap[k])) events.push({ type: 'changed', at, before: oldMap[k], stay: newMap[k] });
    });
    Object.keys(oldMap).forEach(k => {
      if (!newMap[k]) events.push({ type: 'removed', at, stay: oldMap[k] });
    });
    return events;
  }

  function mergeHistory(existing, events, limit) {
    return (events || []).concat(existing || []).slice(0, limit || 100);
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

  const api = { staySnapshot, stayKey, payoutMonths, snapshotMeta, diffStays, mergeHistory, pdfKey };
  if (typeof module !== 'undefined') module.exports = api; else root.BACKUP = api;
})(this);
