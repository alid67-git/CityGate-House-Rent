// 2026 statement ledger for Citygate P111.
// Inputs come from the monthly Rental Details sheets; the rest follows the owner workbook.
(function (root) {
  const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const RATES = { cleanPerNight: 450, elecPerUnit: 6, waterPerUnit: 20, citygateShare: 0.3, wht: 0.15 };

  const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const numOrNull = v => {
    if (v === '' || v == null) return null;
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  // Yellow cells from Tayland_Ev_Gelirleri_2026. August–December were still empty in that file.
  const SEED = {
    property: 'P111',
    year: 2026,
    source: 'Citygate aylık Rental Details ekstreleri',
    months: [
      { nights: 27, room: 129796.75, elecUnits: 404.7, waterUnits: 5, statementNet: 68495.54 },
      { nights: 25, room: 88841.61, elecUnits: 524.1, waterUnits: 6, statementNet: 44224.57 },
      { nights: 26, room: 68272.02, elecUnits: 465.7, waterUnits: 4, statementNet: 31950.20 },
      { nights: 24, room: 43800.47, elecUnits: 568.5, waterUnits: 7, statementNet: 17522.44 },
      { nights: 6, room: 6793.24, elecUnits: 141.2, waterUnits: 4, statementNet: 1883.79 },
      { nights: 1, room: 1136, elecUnits: 107.2, waterUnits: 1, statementNet: 13.57 },
      { nights: 6, room: 7326.41, elecUnits: 216.2, waterUnits: 5, statementNet: 1921.38 },
      null, null, null, null, null
    ]
  };

  function blankMonth() {
    return { nights: null, room: null, elecUnits: null, waterUnits: null, statementNet: null };
  }

  function normalizeMonth(raw) {
    const m = blankMonth();
    if (!raw || typeof raw !== 'object') return m;
    m.nights = numOrNull(raw.nights);
    m.room = numOrNull(raw.room);
    m.elecUnits = numOrNull(raw.elecUnits);
    m.waterUnits = numOrNull(raw.waterUnits);
    m.statementNet = numOrNull(raw.statementNet);
    return m;
  }

  function hasStatement(m) {
    return m && m.room != null;
  }

  function calcMonth(raw, rates) {
    const r = rates || RATES;
    const input = normalizeMonth(raw);
    if (!hasStatement(input)) return { input, filled: false };
    const nights = input.nights || 0;
    const clean = round2(nights * r.cleanPerNight);
    const elec = round2((input.elecUnits || 0) * r.elecPerUnit);
    const water = round2((input.waterUnits || 0) * r.waterPerUnit);
    const expenses = round2(clean + elec + water);
    const balance = round2(input.room - expenses);
    const citygate = round2(balance * r.citygateShare);
    const owner = round2(balance - citygate);
    const tax = round2(owner * r.wht);
    const net = round2(owner - tax);
    const statementNet = input.statementNet;
    const diff = statementNet == null ? null : round2(net - statementNet);
    return {
      input, filled: true, nights, room: input.room,
      clean, elec, water, expenses, balance, citygate, owner, tax, net,
      statementNet, diff,
      received: statementNet == null ? net : statementNet
    };
  }

  function daysInMonth(year, monthIndex) {
    if (monthIndex === 1 && ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0)) return 29;
    return DAYS[monthIndex];
  }

  function seedLedger() {
    return {
      property: SEED.property,
      year: SEED.year,
      source: SEED.source,
      months: SEED.months.map(normalizeMonth)
    };
  }

  function mergeLedger(saved) {
    const base = seedLedger();
    if (!saved || !Array.isArray(saved.months)) return base;
    saved.months.forEach((m, i) => {
      if (i < 12 && m && m.edited) base.months[i] = Object.assign(normalizeMonth(m), { edited: true });
    });
    return base;
  }

  function summarize(ledger, rates) {
    const year = (ledger && ledger.year) || SEED.year;
    const months = ((ledger && ledger.months) || []).map((m, i) => {
      const calc = calcMonth(m, rates);
      const days = daysInMonth(year, i);
      return Object.assign({ index: i, name: AY[i], days, occupancy: calc.filled && days ? (calc.nights || 0) / days : null }, calc);
    });
    const filled = months.filter(m => m.filled);
    const sum = key => round2(filled.reduce((s, m) => s + (m[key] || 0), 0));
    const nights = filled.reduce((s, m) => s + (m.nights || 0), 0);
    const room = sum('room');
    const received = sum('received');
    const net = sum('net');
    const statementNet = round2(filled.reduce((s, m) => s + (m.statementNet == null ? 0 : m.statementNet), 0));
    const statementMonths = filled.filter(m => m.statementNet != null).length;
    return {
      property: (ledger && ledger.property) || SEED.property,
      year,
      months,
      filledCount: filled.length,
      nights,
      room,
      expenses: sum('expenses'),
      citygate: sum('citygate'),
      owner: sum('owner'),
      tax: sum('tax'),
      net,
      statementNet,
      statementMonths,
      received,
      avgReceived: filled.length ? round2(received / filled.length) : 0,
      conversion: room ? received / room : 0,
      adr: nights ? round2(room / nights) : 0,
      mismatch: filled.filter(m => m.diff != null && Math.abs(m.diff) >= 0.02)
    };
  }

  function combineYear(ledger, portalMonths, share) {
    const sum = summarize(ledger);
    const ratio = share > 0 ? share : 0.7;
    const months = sum.months.map((m, i) => {
      if (m.filled) return { income: m.room || 0, net: m.received || 0, source: 'statement' };
      const income = Number((portalMonths || [])[i]) || 0;
      return { income, net: round2(income * ratio), source: income ? 'portal' : '' };
    });
    return {
      months,
      income: round2(months.reduce((s, m) => s + m.income, 0)),
      net: round2(months.reduce((s, m) => s + m.net, 0)),
      enteredIncome: sum.room,
      enteredNet: sum.received
    };
  }

  const api = { AY, RATES, SEED, round2, calcMonth, seedLedger, mergeLedger, summarize, combineYear, hasStatement, normalizeMonth, daysInMonth };
  if (typeof module !== 'undefined') module.exports = api; else root.LEDGER = api;
})(this);
