const { JSDOM } = require('jsdom');
const CM = require('../www/parse.js');
const LEDGER = require('../www/ledger.js');
const REPORT = require('../www/report.js');
const UPDATE = require('../www/update.js');
const BACKUP = require('../www/backup.js');
const SCHEDULE = require('../www/schedule.js');
const CHANGELOG = require('../www/changelog.js');
const CALDRAG = require('../www/caldrag.js');
const LAYOUT = require('../www/layout.js');
const I18N = require('../www/i18n.js');

const dom = new JSDOM('');
const P = dom.window.DOMParser;

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('FAIL', msg); }
  else console.log('ok', msg);
}
function close(a, b, msg) { assert(Math.abs(a - b) < 0.001, msg + ` (${a} vs ${b})`); }

const sum = LEDGER.summarize(LEDGER.seedLedger());
close(sum.received, 166011.49, 'P110 received net');
close(sum.room, 345966.5, 'P110 room revenue');
close(sum.tax, 29296.14, 'P110 withholding');
assert(sum.filledCount === 7, 'seven statement months');
assert(sum.mismatch.length === 0, 'statement nets match calculation within 1 satang');
close(sum.months[0].statementNet, 68495.54, 'January statement net');
assert(!sum.months[7].filled, 'August still empty');

const y2024 = LEDGER.summarize(LEDGER.seedLedger(2024));
assert(y2024.filledCount === 7, '2024 has June through December statements');
assert(!y2024.months[0].filled && !y2024.months[4].filled, '2024 January through May stay empty');
close(y2024.months[5].statementNet, 1964.48, 'June 2024 statement net');
close(y2024.months[8].input.waterUnits, 0, 'September 2024 water units are zero');
close(y2024.months[5].clean, 1500, '2024 cleaning is the flat monthly fee');
close(y2024.tax, 0, '2024 statements do not withhold tax');
assert(y2024.mismatch.length === 0, '2024 statement nets match the flat-fee calculation');
close(y2024.received, 119789.68, '2024 received net');
close(y2024.room, 196882.93, '2024 room revenue');

const y2025 = LEDGER.summarize(LEDGER.seedLedger(2025));
assert(y2025.filledCount === 12, '2025 has January through December statements');
close(y2025.months[0].statementNet, 83206, 'January 2025 statement net');
close(y2025.months[0].nights, 35, 'January 2025 statement nights');
close(y2025.months[2].net, 24134.76, 'March 2025 calculated net');
close(y2025.months[6].statementNet, 9200.50, 'July 2025 statement net');
close(y2025.months[10].nights, 39, 'November 2025 statement nights');
close(y2025.months[11].statementNet, 36246.09, 'December 2025 statement net');
assert(y2025.mismatch.length === 0, '2025 statement nets match within 1 satang');
close(y2025.received, 240984.26, '2025 received net');
close(y2025.room, 565520.96, '2025 room revenue');

const migrated = LEDGER.mergeLedgers({ months: [null, { nights: 2, room: 1000, elecUnits: 1, waterUnits: 1, statementNet: 10, edited: true }] });
close(migrated[2026].months[1].room, 1000, 'old saved 2026 edits still load');
close(migrated[2024].months[5].room, 5488.80, '2024 seed stays in place after an old save');
const report = REPORT.build(LEDGER.mergeLedgers(null));
assert(report.years.length === 3, 'report compares 2024, 2025, and 2026');
close(report.years[0].received, 119789.68, '2024 report net');
close(report.years[1].received, 240984.26, '2025 report net');
close(report.years[2].received, 166011.49, '2026 report net');
close(report.years[1].avgReceived, 20082.02, '2025 monthly average net');
assert(report.years[0].filledCount === 7 && report.years[1].filledCount === 12 && report.years[2].filledCount === 7, 'report counts only months with a statement');
assert(!report.compare[0].cells[0].filled && report.compare[0].cells[1].received === 83206 && report.compare[0].cells[2].received === 68495.54, 'January comparison uses statement nets');
assert(report.months[0].year === 2024 && report.months[0].index === 0 && !report.months[0].filled, 'month list starts with empty January 2024');
assert(report.months[5].received === 1964.48 && report.months[18].received === 9200.5, 'month list keeps June 2024 and July 2025 in order');
assert(report.filledCount === 26, 'report average uses 26 statement months');
close(report.received, 526785.43, 'report total net');
close(report.avgReceived, 20260.98, 'average net ignores empty months');
assert(!report.compare[11].cells[2].filled && !report.months[35].filled, 'December 2026 stays empty until portal figures are supplied');
assert(!report.months[31].filled && !report.months[32].filled && !report.months[33].filled && !report.months[34].filled, 'August through November 2026 stay empty');
const withDecember = REPORT.build(LEDGER.mergeLedgers(null), { months: [{ year: 2026, index: 11, nights: 12, occupancy: 0.4, room: 24000, received: 9000 }] });
assert(withDecember.months[35].filled && withDecember.months[35].partial && withDecember.months[35].received === 9000, 'December 2026 enters the report from the current portal net');
assert(!withDecember.months[31].filled && !withDecember.compare[7].cells[2].filled, 'empty 2026 months stay empty when December is added');
close(withDecember.years[2].received, 175011.49, '2026 report net includes the open December amount');
close(withDecember.received, 535785.43, 'report total includes the open December amount');
assert(withDecember.filledCount === 27 && withDecember.partialCount === 1 && withDecember.years[2].filledCount === 8, 'December counts as an open report month');
const decemberStatement = LEDGER.mergeLedgers(null);
decemberStatement[2026].months[11] = { nights: 8, room: 10000, elecUnits: 1, waterUnits: 1, statementNet: 1200 };
const closedDecember = REPORT.build(decemberStatement, { months: [{ year: 2026, index: 11, nights: 12, occupancy: 0.4, room: 24000, received: 9000 }] });
assert(closedDecember.months[35].filled && !closedDecember.months[35].partial && closedDecember.months[35].received === 1200, 'a December statement replaces the portal amount');
const pdf = REPORT.pdfFromJpegs([{ width: 8, height: 8, jpeg: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]) }]);
assert(String.fromCharCode(pdf[0], pdf[1], pdf[2], pdf[3], pdf[4]) === '%PDF-', 'report PDF starts with a PDF header');
assert(Buffer.from(pdf).includes(Buffer.from('/DCTDecode')), 'report PDF stores the page image');

const combined2024 = LEDGER.combineYear(LEDGER.seedLedger(2024), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0.7);
close(combined2024.income, 196882.93, '2024 year income uses statement room revenue');
close(combined2024.net, 119789.68, '2024 year net uses statement amounts received');

const calHtml = `
<table id="owner-calendar">
  <thead><tr><th>Villa</th>${Array.from({ length: 31 }, (_, i) => `<th>${i + 1}</th>`).join('')}</tr></thead>
  <tbody><tr>
    <td class="gray-color">Citygate P111</td>
    ${Array.from({ length: 31 }, (_, i) => {
      const d = i + 1;
      if (d === 10) return '<td class="half-checked-bottom" title="Price: 3200"></td>';
      if (d > 10 && d < 13) return '<td class="red" title="Price: 3200"></td>';
      if (d === 13) return '<td class="half-checked-upper"></td>';
      if (d === 20) return '<td class="yellow"></td>';
      return '<td></td>';
    }).join('')}
  </tr></tbody>
</table>`;
const days = CM.parseOwnerCalendar(calHtml, '2026-12-01', P);
assert(days.length === 31, 'December has 31 day cells');
assert(days[9].status === 'Check-in' && days[9].date === '2026-12-10', 'check-in on the 10th');
assert(days[10].status === 'Booked' && days[11].status === 'Booked', 'booked nights');
assert(days[12].status === 'Check-out' && days[12].date === '2026-12-13', 'check-out on the 13th');
assert(days[19].kind === 'owner', 'owner day');
const stays = CM.staysFrom(days);
assert(stays.length === 2, 'one guest stay and one owner stay');
assert(stays[0].checkin === '2026-12-10' && stays[0].checkout === '2026-12-13' && stays[0].nights === 3, 'guest stay is 3 nights');
close(stays[0].total, 9600, 'guest stay total uses nightly price');
assert(stays[1].kind === 'owner' && stays[1].checkin === '2026-12-20', 'owner stay');

const payHtml = `
<table class="payment-report-v2-table">
  <thead><tr><th>Property</th><th>Document</th><th>Start</th><th>End</th><th>Sent</th><th>Amount</th></tr></thead>
  <tbody><tr>
    <td>P111</td><td>Rental Details Dec</td><td>01-12-2026</td><td>31-12-2026</td><td>05-01-2027</td><td>12,450.50</td>
    <td><a href="/VM/external-user/report.pdf">PDF</a></td>
  </tr></tbody>
</table>`;
const pays = CM.parsePayouts(payHtml, P);
assert(pays.length === 1, 'payout row parsed without a Document Name header');
assert(pays[0].document === 'Rental Details Dec', 'document column');
close(pays[0].amount, 12450.50, 'payout amount');
assert(pays[0].links[0] === '/VM/external-user/report.pdf', 'pdf link');

const calPage = `<!DOCTYPE html><html><body>
<form id="calendar-date-filter-form">
<input type="hidden" name="business_unit" value="1">
<input class="daterange" name="date_range" value="">
<select name="villa"><option value="9" selected>P111</option></select>
<input type="hidden" name="villa_id" value="9">
</form>
<script>
function getVillaBookingDetail(mm, yyyy, villa_id, date_range) {
  $.ajax({
    url: '/VM/external-user/getVillaBookingDetail',
    type: 'POST',
    data: { mm: mm, yyyy: yyyy, villa_id: villa_id, date_range: date_range }
  });
}
$(document).ready(function() {
  getVillaBookingDetail(mm, yyyy, villa_id, date_range);
});
</script>
</body></html>`;
const cfg = CM.calendarConfig(calPage, P);
assert(cfg.url === '/VM/external-user/getVillaBookingDetail', 'calendar url comes from the function, got ' + cfg.url);
assert(cfg.fields.villa_id === '9', 'villa id read from the page');
assert(cfg.rangeKey === 'date_range', 'date range field');
assert(cfg.monthKey === 'mm' && cfg.yearKey === 'yyyy', 'month and year fields');
assert(!/[();]/.test(cfg.url), 'calendar url is not a script fragment');

const tokenPage = calPage.replace('<script>', '<script>\nvar csrfToken = "abc123token";\n');
assert(CM.calendarConfig(tokenPage, P).token === 'abc123token', 'csrf token read from page script');
assert(CM.calendarConfig(calPage, P).villaId === '9', 'villa id read for the calendar request');
assert(CM.villaIdFrom('<select id="villa"><option value="4">Other</option><option value="9" selected>P111</option></select>', P) === '9', 'selected villa id');
assert(CM.villaIdFrom('<select id="villa"><option value="0" selected>All</option><option value="77">Citygate P111</option></select>', P, 'Citygate P111') === '77', 'villa id 0 is ignored and the property name is used');
assert(CM.villaIdFromPayload(JSON.stringify([{ id: 0, name: 'All' }, { id: 77, villa: 'Citygate P111' }]), 'P111', P) === '77', 'villa list payload picks the named property');
assert(CM.usableVillaId('0') === '' && CM.usableVillaId('77') === '77', 'zero is not a villa id');

const liveCal = `<!DOCTYPE html><html><body>
<select id="villa" name="villa"><option value="42" selected>Citygate P111</option></select>
<input class="daterange" name="date_range" value="">
<script>
var csrfToken = "tok";
function getVillaBookingDetail(month, year, date_range) {
  $.ajax({
    url: SITE_URL+'/external-user/getVillaBookingDetail',
    type: 'POST',
    dataType: "JSON",
    data: { villa_id: $('#villa').val(), month: month, year: year, date_range: date_range }
  });
}
$(function(){ getVillaBookingDetail('', '', ''); });
$('.daterange').daterangepicker({ locale: { format: 'DD/MM/YYYY', separator: ' - ' } });
</script>
</body></html>`;
const liveCfg = CM.calendarConfig(liveCal, P);
assert(liveCfg.fields.villa_id === '42', 'live calendar villa id');
assert(liveCfg.monthKey === 'month' && liveCfg.yearKey === 'year', 'live calendar uses month and year');
assert(/DD\/MM\/YYYY/.test(liveCfg.hint) && /getVillaBookingDetail\('', '', ''\)/.test(liveCfg.hint), 'calendar hint keeps the page date format and first call');
const attempts = CM.calendarAttempts(2026, 12);
assert(attempts[0].label === 'month' && attempts[0].date_range === '' && attempts[0].month === '12', 'first calendar try asks by month');
assert(attempts.some(a => a.date_range === '01/12/2026 - 31/12/2026'), 'day-month range is one of the tries');
assert(CM.bookingJsonOk('{"response":"success","days_name":{"2026-12-01":"Tue"},"result":[]}'), 'success json is recognised');
assert(!CM.bookingJsonOk('<html><h2>An Internal Error Has Occurred</h2></html>'), 'error html is not booking json');
assert(/Internal Error/.test(CM.portalError('<h2>An Internal Error Has Occurred</h2><strong>Error: </strong> An Internal Error Has Occurred.')), 'portal error text is shortened');

const spacedPay = '<html><head>' + ' '.repeat(80) + '<script src="/VM/js/app.js"></script></head><body>' + ' '.repeat(400) + '<table class="payment-report-v2-table"><tr><th>Document</th><th>Amount</th></tr></table><script>var x = "' + 'z'.repeat(200) + '";</script></body></html>';
const payDiag = CM.payoutDiag(spacedPay, P);
assert(payDiag.sample.startsWith('<table'), 'payout sample starts at the table, got ' + payDiag.sample.slice(0, 40));
assert(payDiag.tables[0] && payDiag.tables[0].headers[0] === 'Document', 'payout diagnostic lists table headers');
const ajaxPay = CM.payoutDiag('<table class="payment-report-v2-table"><tbody></tbody></table><script>$("#zero_config").DataTable({ ajax: "/VM/external-user/getPaymentReportV2" });</script>', P);
assert(ajaxPay.urls.includes('/VM/external-user/getPaymentReportV2'), 'payout diagnostic finds the table ajax url');
const loosePays = CM.parsePayouts('<table><tr><td>P111</td><td>Dec statement</td><td>01-12-2026</td><td>31-12-2026</td><td>12,450.50</td><td><a href="/VM/external-user/report.pdf">PDF</a></td></tr></table>', P);
assert(loosePays.length === 1 && loosePays[0].links[0] === '/VM/external-user/report.pdf', 'payout row parsed from dates and a pdf link');
const jsonPays = CM.parsePayoutPayload(JSON.stringify({ data: [{ property: 'P111', document: 'Dec', start: '01-12-2026', end: '31-12-2026', payment: '100.00', pdf: '/VM/a.pdf' }] }), P);
assert(jsonPays.length === 1 && jsonPays[0].amount === 100, 'payout json payload');

const bookingJson = JSON.stringify({
  response: 'success',
  days_name: { '2026-12-10': 'Thu', '2026-12-11': 'Fri', '2026-12-12': 'Sat', '2026-12-13': 'Sun' },
  result: [{ villa: 'Condo Citygate P111', '2026-12-10': 'half-checked-bottom', '2026-12-11': 'red', '2026-12-12': 'red', '2026-12-13': 'half-checked-upper' }]
});
const jsonDays = CM.parseBookingJson(bookingJson, 'P111');
assert(jsonDays.length === 4 && jsonDays[0].status === 'Check-in' && jsonDays[1].status === 'Booked' && jsonDays[3].status === 'Check-out', 'json calendar days');
const liveBooking = JSON.stringify({
  response: 'success',
  message: 'These properties are available between December',
  result: [{
    villa: ' Citygate P111',
    display_price: 'yes',
    dates: {
      '2026-12-10': { availability: 'half-checked-bottom', price: '3200' },
      '2026-12-11': { availability: 'booked', price: '3200' },
      '2026-12-12': { availability: 'empty', price: '' }
    }
  }]
});
const liveDays = CM.parseBookingJson(liveBooking, 'Condo Citygate P111');
assert(liveDays.length === 3 && liveDays[0].status === 'Check-in' && liveDays[1].status === 'Booked' && liveDays[1].price === 3200 && liveDays[2].status === '', 'live calendar dates use availability and price');
const pricedEmpty = JSON.stringify({
  response: 'success',
  days_name: { '2026-12-20': 'Sun', '20-12-2026': 'Sun' },
  result: [{ villa: 'Citygate P111', dates: { '20-12-2026': { availability: 'empty', price: '4100' }, '2026-12-21': { availability: 'empty', price: '' } } }]
});
const pricedDays = CM.parseBookingJson(pricedEmpty, 'P111');
assert(pricedDays.some(d => d.date === '2026-12-20' && d.status === 'Booked' && d.price === 4100), 'a priced day stays booked even if availability says empty');
assert(pricedDays.some(d => d.date === '2026-12-21' && d.status === ''), 'an empty day without a price stays empty');
assert(CM.bookingAvailabilities(liveBooking).includes('booked'), 'availability values are listed');
assert(CM.payoutTableUrl('$("#zero_config").DataTable({ ajax: { url: "/VM/external-user/getPaymentReportData", type: "POST" } })') === '/VM/external-user/getPaymentReportData', 'payout table ajax url');

assert(UPDATE.isNewer('1.4.0', '1.3.0'), '1.4.0 is newer than 1.3.0');
assert(!UPDATE.isNewer('1.4.0', '1.4.0'), 'same version is not newer');
assert(!UPDATE.isNewer('1.2.9', '1.3.0'), 'older remote is not newer');
assert(UPDATE.isNewer('1.10.0', '1.9.0'), 'minor versions compare numerically');
assert(UPDATE.newest(['v1.4.7', '1.4.8', 'android-latest', '1.4.6']) === '1.4.8', 'newest version ignores rolling tags');

const prevPull = {
  calendarOk: true,
  stays: [{ checkin: '2027-01-03', checkout: '2027-01-13', nights: 10, total: 34250, kind: 'guest' }]
};
const nextPull = {
  calendarOk: true,
  fetchedAt: 1,
  stays: [{ checkin: '2027-02-01', checkout: '2027-02-05', nights: 4, total: 12000, kind: 'guest' }],
  payouts: [{ start: '01/01/2027', document: 'Jan', links: ['/r.pdf'] }, { start: '2026-12-01', document: 'Dec' }]
};
const stayDiff = BACKUP.diffStays(prevPull, nextPull);
assert(stayDiff.some(e => e.type === 'removed' && e.stay.checkin === '2027-01-03' && e.stay.nights === 10), 'removed stay keeps dates and nights');
assert(stayDiff.some(e => e.type === 'new' && e.stay.checkin === '2027-02-01'), 'new stay is recorded');
assert(BACKUP.payoutMonths(nextPull.payouts).join(',') === '2027-01,2026-12', 'backup lists report months');
assert(BACKUP.mergeHistory([{ type: 'new' }], stayDiff, 2).length === 2, 'history keeps the newest events');
const dupAt = new Date(2026, 11, 25, 1, 50).getTime();
const dupStay = { checkin: '2026-12-18', checkout: '2027-01-02', nights: 15, total: 54351, kind: 'guest' };
const dupHistory = [
  { type: 'removed', at: dupAt, stay: dupStay },
  { type: 'removed', at: dupAt + 20000, stay: dupStay },
  { type: 'new', at: new Date(2025, 5, 15, 12).getTime(), stay: { checkin: '2025-06-20', checkout: '2025-06-24', nights: 4, total: 12000, kind: 'guest' } }
];
assert(BACKUP.dedupeHistory(dupHistory).length === 2, 'the same change in the same minute is kept once');
assert(BACKUP.historyYears(dupHistory).join(',') === '2026,2025', 'history years list newest first');
assert(BACKUP.historyForYear(dupHistory, '2025').length === 1 && BACKUP.historyForYear(dupHistory, '2025')[0].stay.checkin === '2025-06-20', 'a year filter keeps that year’s changes');
function nightDays(checkin, checkout, status) {
  const days = [];
  let cursor = checkin;
  while (cursor !== checkout) {
    days.push({ date: cursor, status: status, price: status ? 1000 : 0 });
    const p = cursor.split('-').map(Number);
    cursor = new Date(Date.UTC(p[0], p[1] - 1, p[2] + 1)).toISOString().slice(0, 10);
  }
  return days;
}
const stayNights = nightDays('2026-12-18', '2027-01-02', 'Booked');
const prevCovered = { calendarOk: true, days: stayNights, stays: [dupStay] };
const missingJanuary = { calendarOk: true, days: stayNights.filter(d => d.date < '2027-01-01'), stays: [] };
const clearedCovered = { calendarOk: true, days: nightDays('2026-12-18', '2027-01-02', ''), stays: [] };
assert(!BACKUP.diffStays(prevCovered, missingJanuary).some(e => e.type === 'removed'), 'a missing calendar day does not record the stay as deleted');
assert(BACKUP.diffStays(prevCovered, clearedCovered).some(e => e.type === 'removed' && e.stay.checkin === '2026-12-18'), 'a stay gone from a complete calendar is recorded as deleted');
assert(BACKUP.pdfKey(nextPull.payouts[0]) === BACKUP.pdfKey({ start: '01/01/2027', document: 'Jan', links: ['/r.pdf'] }), 'pdf key is stable');
assert(I18N.t('tr', 'ledgerTitle') === 'P111 ekstre gelirleri' && I18N.t('en', 'ledgerTitle') === 'P111 statement income', 'statement section is named P111');
const combined = LEDGER.combineYear(LEDGER.seedLedger(), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 51106], 35774 / 51106);
close(combined.enteredIncome, 345966.5, 'entered room income stays in the year total');
close(combined.income, 345966.5 + 51106, 'year total adds portal income for months without a statement');
assert(I18N.t('tr', 'threeMonths') === 'Üç ay' && I18N.t('en', 'threeMonths') === 'Three months' && I18N.t('th', 'threeMonths') === 'สามเดือน', 'three-month summary label exists in each language');
assert(!I18N.STR.tr.backupWhen && !I18N.STR.en.backupWhen && !I18N.STR.th.backupWhen, 'phone backup date line is not shown');
assert(I18N.t('en', 'settings') === 'Settings' && I18N.t('th', 'calendar') === 'ปฏิทิน' && I18N.t('tr', 'logout') === 'Çıkış', 'settings strings exist in Turkish, English, and Thai');
assert(I18N.t('tr', 'checkTitle') === 'Gün içi kontrol' && I18N.t('en', 'changedStayNotice') === 'Changed booking' && I18N.t('th', 'checkOn') === 'เปิด', 'daytime check strings exist in each language');
const morning = new Date(2026, 11, 28, 8, 59).getTime();
const nine = new Date(2026, 11, 28, 9, 0).getTime();
const afternoon = new Date(2026, 11, 28, 14, 5).getTime();
const evening = new Date(2026, 11, 28, 20, 0).getTime();
assert(SCHEDULE.latestDue(morning).getTime() === new Date(2026, 11, 27, 20, 0).getTime(), 'before 09:00 the latest check is the previous 20:00');
assert(SCHEDULE.latestDue(nine).getHours() === 9 && SCHEDULE.nextDue(nine).getHours() === 14, '09:00 is due and the next check is 14:00');
assert(SCHEDULE.isDue(afternoon, nine) && !SCHEDULE.isDue(afternoon, new Date(2026, 11, 28, 14, 0).getTime()), '14:05 still needs a check unless the 14:00 slot already ran');
assert(SCHEDULE.nextDue(evening).getTime() === new Date(2026, 11, 29, 9, 0).getTime(), 'after 20:00 the next check is tomorrow at 09:00');
assert(I18N.t('tr', 'backToData') === 'Kayıtlı verilere dön' && I18N.t('tr', 'login') === 'Giriş yap', 'session warning can open sign-in');
assert(Object.keys(I18N.STR.tr).every(k => I18N.STR.en[k] && I18N.STR.th[k]), 'every Turkish string has English and Thai');
const home = require('fs').readFileSync(require('path').join(__dirname, '../www/index.html'), 'utf8');
const order = ['id="heroMonths"', 'id="months"', 'id="hist"', 'id="yearAhead"', 'id="ytabs"', 'id="reportBody"', 'id="ledSum"', 'id="langs"'];
assert(!home.includes('id="yearEntered"') && !home.includes('id="pay"'), 'year summary and home screen omit the repeated figures and payment reports');
assert(order.every((id, i) => home.indexOf(id) > (i ? home.indexOf(order[i - 1]) : 0)), 'home keeps the three-month summary and calendar, then follows the earnings order');
assert(home.includes('id="histFold"') && home.includes('id="hist"'), 'booking history still opens from its title');
assert(home.includes('id="checkOn"') && home.includes('09:00') && home.includes('14:00') && home.includes('20:00') && home.includes('schedule.js'), 'settings show the daytime check hours');
assert(home.includes('id="appVer"') && home.includes('id="verSheet"') && home.includes('changelog.js'), 'tapping the version opens the version history');
const versions = CHANGELOG.ENTRIES.map(entry => entry.version);
assert(versions[0] === require('../package.json').version && versions[versions.length - 1] === '1.0.0', 'version history runs from the current version back to 1.0.0');
assert(CHANGELOG.ENTRIES.every(entry => entry.tr && entry.en && entry.th), 'every version note exists in Turkish, English, and Thai');
assert(CHANGELOG.list('en')[0].text.indexOf('Booking history sits under the calendar') === 0 && CHANGELOG.list('th')[0].version === versions[0], 'version history follows the selected language');
assert(home.includes('class="brand"') && home.includes('brand-unit') && home.includes('appTagline'), 'sign-in and home show the Citygate P111 title');
assert(I18N.t('tr', 'appTagline') === 'Mülk sahibi geliri' && I18N.t('en', 'appTagline') === 'Owner income' && I18N.t('th', 'appTagline') === 'รายได้เจ้าของ', 'the title line exists in Turkish, English, and Thai');
assert(CALDRAG.stepForDrag(-80, 4, true) === 1 && CALDRAG.stepForDrag(80, -3, true) === -1, 'a sideways drag after the hold moves the calendar');
assert(CALDRAG.stepForDrag(-80, 4, false) === 0 && CALDRAG.stepForDrag(-20, 0, true) === 0 && CALDRAG.stepForDrag(-50, 70, true) === 0, 'a short move, a move before the hold, or a vertical drag does not change the month');
assert(CALDRAG.movedTooFar(12, 0) && !CALDRAG.movedTooFar(3, 3), 'moving before the hold cancels the calendar drag');
assert(home.includes('caldrag.js') && home.includes('touch-action:pan-y') && home.includes('month-track'), 'the calendar months can be held and dragged');
assert(CALDRAG.HOLD_MS <= 200, 'the calendar hold is short');
assert(!require('fs').readFileSync(require('path').join(__dirname, '../www/app.js'), 'utf8').includes("translateX(' + dx"), 'a calendar drag does not slide the three months together');
assert(require('fs').readFileSync(require('path').join(__dirname, '../www/app.js'), 'utf8').includes('playMonthSlide'), 'a month change slides in one month');
assert(I18N.t('tr', 'dayBookedCount').indexOf('basılı tutup') > 0 && I18N.t('en', 'dayBookedCount').indexOf('Hold the months') > 0 && I18N.t('th', 'dayBookedCount').indexOf('กดค้าง') > 0, 'the calendar hint explains the hold and drag in each language');
assert(home.includes('id="moduleList"') && home.includes('layout.js') && home.includes('data-module="history"'), 'settings can reorder and hide home sections');
assert(LAYOUT.normalize(null).order.join(',') === 'calendar,history,year,summary,report,ledger', 'booking history starts directly after the calendar');
assert(LAYOUT.move(LAYOUT.normalize(null), 'history', 1).order[2] === 'history', 'a section can move down');
assert(LAYOUT.toggle(LAYOUT.normalize(null), 'report').hidden.report === true, 'a section can be hidden');
assert(I18N.t('tr', 'moduleOrder') === 'Bölüm sırası' && I18N.t('en', 'moduleHide') === 'Hide' && I18N.t('th', 'moduleShow') === 'แสดง', 'module order controls exist in Turkish, English, and Thai');
assert(require('../package.json').version === '1.5.19', 'version history is version 1.5.19');
const gapDays = [
  { date: '2026-12-30', status: 'Booked', price: 1000 },
  { date: '2026-12-31', status: 'Booked', price: 1000 },
  { date: '2027-01-03', status: 'Booked', price: 1000 }
];
const gapStays = CM.staysFrom(gapDays);
assert(gapStays.length === 2 && gapStays[0].checkout === '2027-01-01' && gapStays[1].checkin === '2027-01-03', 'a missing day ends the stay instead of joining the next booking');

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('all passed');
