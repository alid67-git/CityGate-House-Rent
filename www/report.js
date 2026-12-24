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
        filled: m.filled,
        nights: m.filled ? m.nights : null,
        occupancy: m.filled ? occupancyOf(m.nights, m.days) : null,
        room: m.filled ? m.room : null,
        received: m.filled ? m.received : null,
        citygate: m.filled ? m.citygate : null,
        tax: m.filled ? m.tax : null
      }))
    };
  }

  function build(ledgers) {
    const years = [2024, 2025, 2026];
    const blocks = years.map(year => yearBlock((ledgers && ledgers[year]) || ledgerApi().seedLedger(year)));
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
            ? { filled: true, nights: month.nights, room: month.room, received: month.received }
            : { filled: false, nights: null, room: null, received: null };
        })
      })),
      months,
      filledCount: filled.length,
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

  function drawPages(report, labels) {
    const width = 1240, height = 1754, margin = 56, bottom = height - 64;
    const pages = [];
    let canvas, ctx, y;
    const font = (size, weight) => { ctx.font = (weight || '400') + ' ' + size + 'px -apple-system, "Segoe UI", "Noto Sans Thai", sans-serif'; };
    function newPage() {
      canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#0c2430';
      y = margin;
      pages.push(canvas);
    }
    function need(h) { if (y + h > bottom) newPage(); }
    function line(text, size, weight, color) {
      need(size + 16);
      font(size, weight);
      ctx.fillStyle = color || '#0c2430';
      ctx.fillText(text, margin, y + size);
      y += size + 16;
    }
    function row(cols, widths, size, weight) {
      need(size + 16);
      font(size, weight || '400');
      ctx.fillStyle = '#0c2430';
      let x = margin;
      cols.forEach((text, i) => {
        const value = String(text);
        if (i === 0) ctx.fillText(value, x, y + size);
        else {
          const w = ctx.measureText(value).width;
          ctx.fillText(value, x + widths[i] - w, y + size);
        }
        x += widths[i];
      });
      y += size + 14;
      ctx.strokeStyle = '#e2eaee';
      ctx.beginPath();
      ctx.moveTo(margin, y - 6);
      ctx.lineTo(width - margin, y - 6);
      ctx.stroke();
    }

    newPage();
    line(labels.title, 36, '700');
    line(labels.subtitle, 22, '400', '#5b7380');
    y += 8;
    line(labels.yearsTitle, 28, '700');
    const yearW = [180, 250, 250, 220, 228];
    row([labels.year, labels.months, labels.net, labels.room, labels.nights], yearW, 20, '700');
    report.years.forEach(year => {
      row([
        String(year.year),
        String(year.filledCount),
        money(year.received, labels.locale),
        money(year.room, labels.locale),
        year.filledCount ? String(year.nights) : '—'
      ], yearW, 22);
      if (year.filledCount) {
        line(labels.avg + ': ' + labels.net + ' ' + money(year.avgReceived, labels.locale) + ' · ' + labels.room + ' ' + money(year.avgRoom, labels.locale) + ' · ' + labels.nights + ' ' + money(year.avgNights, labels.locale), 18, '400', '#5b7380');
        line(labels.occupancy + ' %' + Math.round((year.occupancy || 0) * 100) + ' · ' + labels.adr + ' ' + money(year.adr, labels.locale) + ' · ' + labels.citygate + ' ' + money(year.citygate, labels.locale) + ' · ' + labels.tax + ' ' + money(year.tax, labels.locale), 18, '400', '#5b7380');
      }
      y += 8;
    });
    y += 6;
    line(labels.allAvg, 28, '700');
    line(labels.months + ' ' + report.filledCount + ' · ' + labels.net + ' ' + money(report.avgReceived, labels.locale) + ' · ' + labels.room + ' ' + money(report.avgRoom, labels.locale) + ' · ' + labels.nights + ' ' + money(report.avgNights, labels.locale), 20);
    line(labels.total + ': ' + labels.net + ' ' + money(report.received, labels.locale) + ' · ' + labels.room + ' ' + money(report.room, labels.locale) + ' · ' + labels.nights + ' ' + report.nights, 20);

    newPage();
    line(labels.monthCompare, 28, '700');
    const cmpW = [200, 300, 300, 300];
    row([labels.month, '2024', '2025', '2026'], cmpW, 20, '700');
    report.compare.forEach(item => {
      row([labels.monthNames[item.index]].concat(item.cells.map(cell => cell.filled ? money(cell.received, labels.locale) : '—')), cmpW, 20);
    });
    y += 10;
    line(labels.monthList, 28, '700');
    const listW = [280, 160, 280, 300];
    row([labels.month, labels.nights, labels.room, labels.net], listW, 20, '700');
    report.months.forEach(month => {
      if (y + 40 > bottom) {
        newPage();
        line(labels.monthList, 28, '700');
        row([labels.month, labels.nights, labels.room, labels.net], listW, 20, '700');
      }
      row([
        labels.monthNames[month.index] + ' ' + month.year,
        month.filled ? String(month.nights) : '—',
        month.filled ? money(month.room, labels.locale) : '—',
        month.filled ? money(month.received, labels.locale) : '—'
      ], listW, 20);
    });

    return pages.map(page => ({
      width: page.width,
      height: page.height,
      jpeg: dataUrlBytes(page.toDataURL('image/jpeg', 0.86))
    }));
  }

  const api = { build, pdfFromJpegs, bytesToBase64, dataUrlBytes, occupancyOf, drawPages };
  if (typeof module !== 'undefined') module.exports = api; else root.REPORT = api;
})(this);
