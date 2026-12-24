// Statement ledger for Citygate P111.
// Inputs come from the monthly Rental Details sheets; the rest follows each year's statement rules.
(function (root) {
  const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const RATES = { cleanPerNight: 450, cleanFlat: null, elecPerUnit: 6, waterPerUnit: 20, citygateShare: 0.3, wht: 0.15 };
  // 2024 statements charged a flat 1,500 cleaning fee and did not withhold tax.
  const RATES_2024 = { cleanPerNight: 0, cleanFlat: 1500, elecPerUnit: 6, waterPerUnit: 20, citygateShare: 0.3, wht: 0 };
  const YEARS = [2024, 2025, 2026];

  const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const numOrNull = v => {
    if (v === '' || v == null) return null;
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  function ratesFor(year) {
    return +year === 2024 ? RATES_2024 : RATES;
  }

  // 2024: June–December statements. January–May were not supplied.
  // 2025: January–December statements.
  // 2026: January–July from the owner workbook. August–December stay open for later entry.
  const SEEDS = {
    2024: {
      property: 'P111',
      year: 2024,
      source: 'Citygate aylık Rental Details ekstreleri',
      months: [
        null, null, null, null, null,
        { nights: 5, room: 5488.80, elecUnits: 190.40, waterUnits: 2, statementNet: 1964.48 },
        { nights: 19, room: 25226.26, elecUnits: 397.20, waterUnits: 10, statementNet: 14800.14 },
        { nights: 25, room: 29495.16, elecUnits: 322.60, waterUnits: 10, statementNet: 18101.69 },
        { nights: 5, room: 7497.73, elecUnits: 110.70, waterUnits: 0, statementNet: 3733.47 },
        { nights: 25, room: 27631.45, elecUnits: 539.50, waterUnits: 9, statementNet: 15900.11 },
        { nights: 28, room: 57579.33, elecUnits: 468.50, waterUnits: 6, statementNet: 37203.83 },
        { nights: 16, room: 43964.20, elecUnits: 376.90, waterUnits: 4, statementNet: 28085.96 }
      ]
    },
    2025: {
      property: 'P111',
      year: 2025,
      source: 'Citygate aylık Rental Details ekstreleri',
      months: [
        { nights: 35, room: 159666.22, elecUnits: 645.70, waterUnits: 10, statementNet: 83206.00 },
        { nights: 14, room: 43151.62, elecUnits: 375.10, waterUnits: 6, statementNet: 20516.20 },
        { nights: 22, room: 53385.82, elecUnits: 467.20, waterUnits: 6, statementNet: 24134.76 },
        { nights: 32, room: 58356.14, elecUnits: 598.90, waterUnits: 5, statementNet: 23956.33 },
        { nights: 22, room: 26934.04, elecUnits: 367.70, waterUnits: 3, statementNet: 8786.86 },
        { nights: 10, room: 11523.09, elecUnits: 278.40, waterUnits: 5, statementNet: 3125.35 },
        { nights: 25, room: 30779.02, elecUnits: 661.00, waterUnits: 5, statementNet: 9200.50 },
        { nights: 26, room: 31657.40, elecUnits: 614.80, waterUnits: 4, statementNet: 9632.22 },
        { nights: 18, room: 19478.52, elecUnits: 296.50, waterUnits: 4, statementNet: 5664.12 },
        { nights: 19, room: 20725.49, elecUnits: 249.10, waterUnits: 9, statementNet: 6248.03 },
        { nights: 39, room: 37440.00, elecUnits: 422.20, waterUnits: 5, statementNet: 10267.80 },
        { nights: 20, room: 72423.60, elecUnits: 394.30, waterUnits: 7, statementNet: 36246.09 }
      ]
    },
    2026: {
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
    }
  };
  const SEED = SEEDS[2026];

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
    const clean = r.cleanFlat != null ? round2(r.cleanFlat) : round2(nights * r.cleanPerNight);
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

  function seedLedger(year) {
    const seed = SEEDS[+year] || SEED;
    return {
      property: seed.property,
      year: seed.year,
      source: seed.source,
      months: seed.months.map(normalizeMonth)
    };
  }

  function applyEdits(base, saved) {
    if (!saved || !Array.isArray(saved.months)) return base;
    saved.months.forEach((m, i) => {
      if (i < 12 && m && m.edited) base.months[i] = Object.assign(normalizeMonth(m), { edited: true });
    });
    return base;
  }

  function mergeLedger(saved) {
    return applyEdits(seedLedger(2026), saved);
  }

  function mergeLedgers(saved) {
    const out = {};
    YEARS.forEach(year => { out[year] = seedLedger(year); });
    if (!saved || typeof saved !== 'object') return out;
    if (Array.isArray(saved.months)) applyEdits(out[2026], saved);
    const years = saved.years && typeof saved.years === 'object' ? saved.years : null;
    if (years) {
      Object.keys(years).forEach(key => {
        const year = +key;
        if (!out[year]) out[year] = seedLedger(year);
        applyEdits(out[year], years[key]);
      });
    }
    return out;
  }

  function summarize(ledger, rates) {
    const year = (ledger && ledger.year) || SEED.year;
    const used = rates || ratesFor(year);
    const months = ((ledger && ledger.months) || []).map((m, i) => {
      const calc = calcMonth(m, used);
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

  const api = {
    AY, RATES, RATES_2024, SEED, SEEDS, YEARS, round2, ratesFor, calcMonth,
    seedLedger, mergeLedger, mergeLedgers, summarize, combineYear, hasStatement, normalizeMonth, daysInMonth
  };
  if (typeof module !== 'undefined') module.exports = api; else root.LEDGER = api;
})(this);
