// Statement report: yearly comparison, month comparison, month list, and averages.
(function (root) {
  const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

  function ledgerApi() {
    if (typeof LEDGER !== 'undefined') return LEDGER;
    if (typeof require === 'function') return require('./ledger.js');
    return null;
  }

  function occupancyOf(nights, days) {
    if (!days) return null;
    return Math.min(1, (Number(nights) || 0) / days);
  }

  function yearBlock(ledger) {
    const L = ledgerApi();
    const sum = L.summarize(ledger);
    const filled = sum.months.filter(m => m.filled);
    const days = filled.reduce((s, m) => s + (m.days || 0), 0);
    const count = filled.length;
    return {
      year: sum.year,
      filledCount: count,
      nights: sum.nights,
      days,
      occupancy: occupancyOf(sum.nights, days),
      room: sum.room,
      received: sum.received,
      citygate: sum.citygate,
      tax: sum.tax,
      adr: sum.nights ? round2(sum.room / sum.nights) : null,
      avgNights: count ? round2(sum.nights / count) : null,
      avgRoom: count ? round2(sum.room / count) : null,
      avgReceived: count ? round2(sum.received / count) : null,
      months: sum.months.map(m => ({
        year: sum.year,
        index: m.index,
        days: m.days,
        filled: m.filled,
        partial: false,
        nights: m.filled ? m.nights : null,
        occupancy: m.filled ? occupancyOf(m.nights, m.days) : null,
        room: m.filled ? m.room : null,
        received: m.filled ? m.received : null,
        citygate: m.filled ? m.citygate : null,
        tax: m.filled ? m.tax : null
      }))
    };
  }

  function recount(block) {
    const filled = block.months.filter(m => m.filled);
    const days = filled.reduce((s, m) => s + (m.days || 0), 0);
    const count = filled.length;
    const nights = filled.reduce((s, m) => s + (m.nights || 0), 0);
    const room = round2(filled.reduce((s, m) => s + (m.room || 0), 0));
    const received = round2(filled.reduce((s, m) => s + (m.received || 0), 0));
    block.filledCount = count;
    block.statementCount = filled.filter(m => !m.partial).length;
    block.nights = nights;
    block.days = days;
    block.occupancy = occupancyOf(nights, days);
    block.room = room;
    block.received = received;
    block.adr = nights ? round2(room / nights) : null;
    block.avgNights = count ? round2(nights / count) : null;
    block.avgRoom = count ? round2(room / count) : null;
    block.avgReceived = count ? round2(received / count) : null;
    block.partial = filled.some(m => m.partial);
  }

  function applyLive(blocks, live) {
    ((live && live.months) || []).forEach(item => {
      const block = blocks.find(year => year.year === +item.year);
      const month = block && block.months[item.index];
      if (!month || month.filled) return;
      const nights = Number(item.nights) || 0;
      const room = round2(item.room || 0);
      const received = round2(item.received || 0);
      if (!nights && !room && !received && item.received == null && item.room == null) return;
      month.filled = true;
      month.partial = true;
      month.nights = nights;
      month.room = room;
      month.received = received;
      month.occupancy = item.occupancy == null ? occupancyOf(nights, month.days) : Math.min(1, Math.max(0, Number(item.occupancy) || 0));
      month.citygate = null;
      month.tax = null;
    });
    blocks.forEach(recount);
  }

  function build(ledgers, live) {
    const years = [2024, 2025, 2026];
    const blocks = years.map(year => yearBlock((ledgers && ledgers[year]) || ledgerApi().seedLedger(year)));
    blocks.forEach(recount);
    applyLive(blocks, live);
    const months = [];
    blocks.forEach(block => block.months.forEach(month => months.push(month)));
    const filled = months.filter(m => m.filled);
    const nights = filled.reduce((s, m) => s + (m.nights || 0), 0);
    const room = round2(filled.reduce((s, m) => s + (m.room || 0), 0));
    const received = round2(filled.reduce((s, m) => s + (m.received || 0), 0));
    const days = blocks.reduce((s, block) => s + block.days, 0);
    return {
      years: blocks,
      compare: Array.from({ length: 12 }, (_, index) => ({
        index,
        cells: blocks.map(block => {
          const month = block.months[index];
          return month.filled
            ? { filled: true, partial: !!month.partial, nights: month.nights, room: month.room, received: month.received }
            : { filled: false, partial: false, nights: null, room: null, received: null };
        })
      })),
      months,
      filledCount: filled.length,
      partialCount: filled.filter(m => m.partial).length,
      nights,
      room,
      received,
      occupancy: occupancyOf(nights, days),
      adr: nights ? round2(room / nights) : null,
      avgNights: filled.length ? round2(nights / filled.length) : null,
      avgRoom: filled.length ? round2(room / filled.length) : null,
      avgReceived: filled.length ? round2(received / filled.length) : null
    };
  }

  function pdfFromJpegs(pages) {
    const list = pages || [];
    const enc = text => {
      const out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255;
      return out;
    };
    const chunks = [];
    let offset = 0;
    const offsets = [0];
    const add = bytes => { chunks.push(bytes); offset += bytes.length; };
    const addText = text => add(enc(text));
    const mark = () => { offsets.push(offset); };

    addText('%PDF-1.4\n');
    const pageIds = list.map((_, i) => 3 + i * 3);
    mark();
    addText('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    mark();
    addText('2 0 obj\n<< /Type /Pages /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] /Count ' + list.length + ' >>\nendobj\n');

    list.forEach((page, i) => {
      const pageId = 3 + i * 3;
      const contentId = pageId + 1;
      const imageId = pageId + 2;
      const jpeg = page.jpeg;
      const content = 'q 595.28 0 0 841.89 0 0 cm /Im' + i + ' Do Q\n';
      mark();
      addText(pageId + ' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im' + i + ' ' + imageId + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>\nendobj\n');
      mark();
      addText(contentId + ' 0 obj\n<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\nendobj\n');
      mark();
      addText(imageId + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + page.width + ' /Height ' + page.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n');
      add(jpeg);
      addText('\nendstream\nendobj\n');
    });

    const xref = offset;
    addText('xref\n0 ' + offsets.length + '\n');
    addText('0000000000 65535 f \n');
    for (let i = 1; i < offsets.length; i++) addText(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    addText('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');

    const out = new Uint8Array(offset);
    let at = 0;
    chunks.forEach(chunk => { out.set(chunk, at); at += chunk.length; });
    return out;
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    if (typeof btoa === 'function') return btoa(bin);
    return Buffer.from(bytes).toString('base64');
  }

  function dataUrlBytes(url) {
    const raw = String(url || '').split(',')[1] || '';
    const bin = typeof atob === 'function' ? atob(raw) : Buffer.from(raw, 'base64').toString('binary');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function money(n, locale) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return (Math.round(Number(n) * 100) / 100).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  const YEAR_COLOR = { 2024: '#0d5c7a', 2025: '#e07a3d', 2026: '#1f8a62' };

  function niceMax(n) {
    if (!n || n <= 0) return 1;
    const exp = Math.pow(10, Math.floor(Math.log10(n)));
    return Math.ceil(n / exp) * exp;
  }

  function mix(a, b, t) {
    const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const A = hex(a), B = hex(b);
    const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
    return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  }

  function heatColor(value, max) {
    if (value == null || !max) return { bg: '#f4f7f8', ink: '#8aa0aa' };
    const t = Math.max(0, Math.min(1, value / max));
    return { bg: mix('#e7f3f1', '#0d5c7a', t), ink: t > 0.58 ? '#ffffff' : '#0c2430' };
  }

  function drawPages(report, labels) {
    const width = 1240, height = 1754, margin = 48, bottom = height - 72;
    const pages = [];
    let canvas, ctx, y, pageNo = 0;
    const font = (size, weight) => { ctx.font = (weight || '400') + ' ' + size + 'px -apple-system, "Segoe UI", "Noto Sans Thai", sans-serif'; };
    const shortMoney = n => {
      if (n == null) return '—';
      const v = Math.round(n);
      if (Math.abs(v) >= 1000) return Math.round(v / 1000).toLocaleString(labels.locale) + 'k';
      return v.toLocaleString(labels.locale);
    };
    function roundRect(x, y0, w, h, r) {
      const rad = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rad, y0);
      ctx.arcTo(x + w, y0, x + w, y0 + h, rad);
      ctx.arcTo(x + w, y0 + h, x, y0 + h, rad);
      ctx.arcTo(x, y0 + h, x, y0, rad);
      ctx.arcTo(x, y0, x + w, y0, rad);
      ctx.closePath();
    }
    function newPage() {
      pageNo += 1;
      canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f4f7f8';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#0d5c7a';
      ctx.fillRect(0, 0, width, 92);
      font(22, '700');
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Citygate P111', margin, 40);
      font(16, '500');
      ctx.fillStyle = '#d5e8ef';
      ctx.fillText(labels.title, margin, 68);
      font(16, '500');
      ctx.fillStyle = '#d5e8ef';
      const stamp = labels.generated || '';
      ctx.fillText(stamp, width - margin - ctx.measureText(stamp).width, 54);
      y = 120;
      pages.push(canvas);
    }
    function footer() {
      pages.forEach((page, i) => {
        const c = page.getContext('2d');
        c.fillStyle = '#0d5c7a';
        c.fillRect(0, height - 48, width, 48);
        c.font = '500 16px -apple-system, "Segoe UI", "Noto Sans Thai", sans-serif';
        c.fillStyle = '#d5e8ef';
        c.fillText(labels.avgNote || '', margin, height - 18);
        const mark = (i + 1) + ' / ' + pages.length;
        c.fillText(mark, width - margin - c.measureText(mark).width, height - 18);
      });
    }
    function need(h) { if (y + h > bottom) newPage(); }
    function heading(text) {
      need(46);
      font(26, '700');
      ctx.fillStyle = '#0c2430';
      ctx.fillText(text, margin, y + 26);
      y += 42;
    }
    function card(x, y0, w, h) {
      ctx.fillStyle = '#ffffff';
      roundRect(x, y0, w, h, 18);
      ctx.fill();
    }

    const maxMonthNet = Math.max(1, ...report.months.filter(m => m.filled).map(m => m.received || 0));
    const contentW = width - margin * 2;

    newPage();
    font(34, '700');
    ctx.fillStyle = '#0c2430';
    ctx.fillText(labels.reportName || labels.title, margin, y + 34);
    y += 46;
    font(18, '400');
    ctx.fillStyle = '#5b7380';
    ctx.fillText(labels.subtitle, margin, y + 18);
    y += 40;

    const kpis = [
      [labels.total + ' · ' + labels.net, '฿ ' + money(report.received, labels.locale), '#0d5c7a'],
      [labels.room, '฿ ' + money(report.room, labels.locale), '#e07a3d'],
      [labels.nights, String(report.nights), '#1f8a62'],
      [labels.occupancy, report.occupancy == null ? '—' : '%' + Math.round(report.occupancy * 100), '#c9852a']
    ];
    const gap = 14;
    const kpiW = (contentW - gap * 3) / 4;
    kpis.forEach((kpi, i) => {
      const x = margin + i * (kpiW + gap);
      card(x, y, kpiW, 128);
      ctx.fillStyle = kpi[2];
      ctx.fillRect(x, y, 8, 128);
      font(16, '600');
      ctx.fillStyle = '#5b7380';
      ctx.fillText(kpi[0], x + 22, y + 36);
      font(28, '700');
      ctx.fillStyle = '#0c2430';
      ctx.fillText(kpi[1], x + 22, y + 84);
    });
    y += 152;

    heading(labels.yearsTitle);
    const yearHead = [labels.year, labels.months, labels.nights, labels.occupancy, labels.room, labels.net, labels.avg];
    const yearW = [110, 130, 110, 120, 230, 230, 214];
    function tableHead(cols, widths) {
      need(44);
      ctx.fillStyle = '#0d5c7a';
      roundRect(margin, y, contentW, 44, 12);
      ctx.fill();
      ctx.fillRect(margin, y + 22, contentW, 22);
      font(16, '700');
      ctx.fillStyle = '#ffffff';
      let x = margin + 14;
      cols.forEach((text, i) => {
        const value = String(text);
        if (i === 0) ctx.fillText(value, x, y + 28);
        else ctx.fillText(value, x + widths[i] - 16 - ctx.measureText(value).width, y + 28);
        x += widths[i];
      });
      y += 44;
    }
    function tableRow(cols, widths, fills, inks, bold) {
      need(46);
      ctx.fillStyle = fills || '#ffffff';
      ctx.fillRect(margin, y, contentW, 46);
      font(18, bold ? '700' : '500');
      let x = margin + 14;
      cols.forEach((text, i) => {
        const value = String(text);
        ctx.fillStyle = (inks && inks[i]) || '#0c2430';
        if (i === 0) ctx.fillText(value, x, y + 30);
        else ctx.fillText(value, x + widths[i] - 16 - ctx.measureText(value).width, y + 30);
        x += widths[i];
      });
      y += 46;
    }
    tableHead(yearHead, yearW);
    report.years.forEach((year, i) => {
      tableRow([
        String(year.year),
        String(year.filledCount),
        year.filledCount ? String(year.nights) : '—',
        year.occupancy == null ? '—' : '%' + Math.round(year.occupancy * 100),
        money(year.filledCount ? year.room : null, labels.locale),
        money(year.filledCount ? year.received : null, labels.locale) + (year.partial ? '*' : ''),
        money(year.avgReceived, labels.locale)
      ], yearW, i % 2 ? '#f7fbfc' : '#ffffff', ['#0c2430', null, null, null, null, YEAR_COLOR[year.year], null]);
    });
    tableRow([
      labels.total, String(report.filledCount), String(report.nights),
      report.occupancy == null ? '—' : '%' + Math.round(report.occupancy * 100),
      money(report.room, labels.locale), money(report.received, labels.locale), money(report.avgReceived, labels.locale)
    ], yearW, '#e7f3ee', null, true);
    y += 28;

    heading(labels.chartBars);
    need(360);
    card(margin, y, contentW, 340);
    const barMax = niceMax(Math.max(1, ...report.years.map(year => Math.max(year.room || 0, year.received || 0))));
    const plotX = margin + 70, plotY = y + 28, plotW = contentW - 110, plotH = 210;
    ctx.strokeStyle = '#e2eaee';
    ctx.fillStyle = '#5b7380';
    font(14, '500');
    for (let t = 0; t <= 4; t++) {
      const gy = plotY + plotH - (plotH * t / 4);
      ctx.beginPath();
      ctx.moveTo(plotX, gy);
      ctx.lineTo(plotX + plotW, gy);
      ctx.stroke();
      const lab = shortMoney(barMax * t / 4);
      ctx.fillText(lab, plotX - 12 - ctx.measureText(lab).width, gy + 5);
    }
    const groupW = plotW / report.years.length;
    report.years.forEach((year, i) => {
      const gx = plotX + i * groupW + groupW / 2;
      const pairs = [[year.room || 0, '#9ec5d1'], [year.received || 0, YEAR_COLOR[year.year]]];
      pairs.forEach((pair, p) => {
        const h = barMax ? plotH * pair[0] / barMax : 0;
        const bx = gx - 46 + p * 48;
        ctx.fillStyle = pair[1];
        roundRect(bx, plotY + plotH - h, 40, Math.max(h, 0), 8);
        ctx.fill();
        font(13, '700');
        ctx.fillStyle = '#0c2430';
        const lab = shortMoney(pair[0]);
        ctx.fillText(lab, bx + 20 - ctx.measureText(lab).width / 2, plotY + plotH - h - 8);
      });
      font(16, '700');
      ctx.fillStyle = '#0c2430';
      ctx.fillText(String(year.year), gx - ctx.measureText(String(year.year)).width / 2, plotY + plotH + 28);
    });
    font(14, '600');
    ctx.fillStyle = '#9ec5d1';
    ctx.fillRect(margin + 24, y + 308, 16, 16);
    ctx.fillStyle = '#0c2430';
    ctx.fillText(labels.room, margin + 48, y + 322);
    ctx.fillStyle = '#0d5c7a';
    ctx.fillRect(margin + 220, y + 308, 16, 16);
    ctx.fillStyle = '#0c2430';
    ctx.fillText(labels.net, margin + 244, y + 322);
    y += 364;

    heading(labels.chartShare);
    need(250);
    card(margin, y, contentW, 230);
    const cx = margin + 150, cy = y + 115, radius = 78;
    let angle = -Math.PI / 2;
    const shareTotal = report.years.reduce((s, year) => s + (year.received || 0), 0) || 1;
    report.years.forEach(year => {
      const slice = ((year.received || 0) / shareTotal) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.fillStyle = YEAR_COLOR[year.year];
      ctx.arc(cx, cy, radius, angle, angle + slice);
      ctx.closePath();
      ctx.fill();
      angle += slice;
    });
    ctx.beginPath();
    ctx.fillStyle = '#ffffff';
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fill();
    font(16, '700');
    ctx.fillStyle = '#0c2430';
    const center = shortMoney(report.received);
    ctx.fillText(center, cx - ctx.measureText(center).width / 2, cy + 6);
    report.years.forEach((year, i) => {
      const ly = y + 48 + i * 52;
      ctx.fillStyle = YEAR_COLOR[year.year];
      roundRect(margin + 280, ly, 18, 18, 4);
      ctx.fill();
      font(20, '700');
      ctx.fillStyle = '#0c2430';
      ctx.fillText(String(year.year), margin + 312, ly + 16);
      font(16, '500');
      ctx.fillStyle = '#5b7380';
      const pct = Math.round(((year.received || 0) / shareTotal) * 100);
      ctx.fillText('฿ ' + money(year.received, labels.locale) + (year.partial ? '*' : '') + ' · ' + year.filledCount + ' ' + labels.months + ' · %' + pct, margin + 390, ly + 16);
    });
    y += 250;

    newPage();
    heading(labels.chartTrend);
    need(360);
    card(margin, y, contentW, 340);
    const lineMax = niceMax(maxMonthNet);
    const lx = margin + 78, ly0 = y + 36, lw = contentW - 120, lh = 230;
    ctx.strokeStyle = '#e2eaee';
    font(14, '500');
    ctx.fillStyle = '#5b7380';
    for (let t = 0; t <= 4; t++) {
      const gy = ly0 + lh - (lh * t / 4);
      ctx.beginPath();
      ctx.moveTo(lx, gy);
      ctx.lineTo(lx + lw, gy);
      ctx.stroke();
      const lab = shortMoney(lineMax * t / 4);
      ctx.fillText(lab, lx - 10 - ctx.measureText(lab).width, gy + 5);
    }
    const monthNames = labels.monthShort || labels.monthNames;
    monthNames.forEach((name, i) => {
      const px = lx + (lw * i / 11);
      font(13, '600');
      ctx.fillStyle = '#5b7380';
      ctx.fillText(name, px - ctx.measureText(name).width / 2, ly0 + lh + 24);
    });
    report.years.forEach(year => {
      ctx.strokeStyle = YEAR_COLOR[year.year];
      ctx.fillStyle = YEAR_COLOR[year.year];
      ctx.lineWidth = 3;
      let started = false;
      ctx.beginPath();
      year.months.forEach((month, i) => {
        if (!month.filled) { started = false; return; }
        const px = lx + (lw * i / 11);
        const py = ly0 + lh - (lh * (month.received || 0) / lineMax);
        if (!started) { ctx.moveTo(px, py); started = true; }
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      year.months.forEach((month, i) => {
        if (!month.filled) return;
        const px = lx + (lw * i / 11);
        const py = ly0 + lh - (lh * (month.received || 0) / lineMax);
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    ctx.lineWidth = 1;
    report.years.forEach((year, i) => {
      const sx = margin + 28 + i * 160;
      ctx.fillStyle = YEAR_COLOR[year.year];
      ctx.fillRect(sx, y + 304, 18, 8);
      font(15, '700');
      ctx.fillStyle = '#0c2430';
      ctx.fillText(String(year.year), sx + 26, y + 314);
    });
    y += 364;

    heading(labels.monthCompare);
    const cmpW = [220, 308, 308, 308];
    tableHead([labels.month, '2024', '2025', '2026'], cmpW);
    report.compare.forEach((item, rowIndex) => {
      const heat = item.cells.map(cell => heatColor(cell.filled ? cell.received : null, maxMonthNet));
      need(46);
      ctx.fillStyle = rowIndex % 2 ? '#f7fbfc' : '#ffffff';
      ctx.fillRect(margin, y, contentW, 46);
      font(18, '600');
      ctx.fillStyle = '#0c2430';
      ctx.fillText(labels.monthNames[item.index], margin + 14, y + 30);
      item.cells.forEach((cell, i) => {
        const x = margin + cmpW[0] + i * cmpW[1] + 10;
        ctx.fillStyle = heat[i].bg;
        roundRect(x, y + 7, cmpW[1] - 20, 32, 8);
        ctx.fill();
        font(17, '700');
        ctx.fillStyle = heat[i].ink;
        const text = cell.filled ? money(cell.received, labels.locale) + (cell.partial ? '*' : '') : '—';
        ctx.fillText(text, x + cmpW[1] - 32 - ctx.measureText(text).width, y + 29);
      });
      y += 46;
    });
    y += 16;
    font(15, '400');
    ctx.fillStyle = '#5b7380';
    ctx.fillText(labels.heatNote || '', margin, y + 16);
    y += 28;

    newPage();
    heading(labels.monthList);
    const listW = [250, 110, 130, 250, 250, 154];
    function listHead() {
      tableHead([labels.month, labels.nights, labels.occupancy, labels.room, labels.net, ''], listW);
    }
    listHead();
    let lastYear = null;
    report.months.forEach((month, index) => {
      if (y + 46 > bottom) {
        newPage();
        heading(labels.monthList);
        listHead();
        lastYear = null;
      }
      if (month.year !== lastYear) {
        need(40);
        ctx.fillStyle = YEAR_COLOR[month.year] || '#0d5c7a';
        ctx.fillRect(margin, y, contentW, 36);
        font(16, '700');
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(month.year), margin + 14, y + 24);
        y += 36;
        lastYear = month.year;
      }
      const bg = month.filled ? (index % 2 ? '#f7fbfc' : '#ffffff') : '#f4f7f8';
      tableRow([
        labels.monthNames[month.index] + (month.partial ? ' *' : ''),
        month.filled ? String(month.nights) : '—',
        month.filled && month.occupancy != null ? '%' + Math.round(month.occupancy * 100) : '—',
        month.filled ? money(month.room, labels.locale) : '—',
        month.filled ? money(month.received, labels.locale) + (month.partial ? '*' : '') : '—',
        ''
      ], listW, bg, month.filled ? null : ['#8aa0aa', '#8aa0aa', '#8aa0aa', '#8aa0aa', '#8aa0aa', '#8aa0aa']);
      if (month.filled) {
        const barW = 120 * ((month.received || 0) / maxMonthNet);
        ctx.fillStyle = '#e2eaee';
        roundRect(margin + contentW - 140, y - 30, 120, 12, 6);
        ctx.fill();
        ctx.fillStyle = YEAR_COLOR[month.year];
        roundRect(margin + contentW - 140, y - 30, Math.max(8, barW), 12, 6);
        ctx.fill();
      }
    });
    y += 18;
    need(70);
    card(margin, y, contentW, 64);
    font(16, '600');
    ctx.fillStyle = '#5b7380';
    ctx.fillText(labels.allAvg, margin + 18, y + 26);
    font(18, '700');
    ctx.fillStyle = '#0c2430';
    ctx.fillText(labels.net + ' ฿ ' + money(report.avgReceived, labels.locale) + '    ' + labels.room + ' ฿ ' + money(report.avgRoom, labels.locale) + '    ' + labels.nights + ' ' + money(report.avgNights, labels.locale), margin + 18, y + 50);

    footer();
    return pages.map(page => ({
      width: page.width,
      height: page.height,
      jpeg: dataUrlBytes(page.toDataURL('image/jpeg', 0.9))
    }));
  }

  const api = { build, pdfFromJpegs, bytesToBase64, dataUrlBytes, occupancyOf, drawPages };
  if (typeof module !== 'undefined') module.exports = api; else root.REPORT = api;
})(this);
