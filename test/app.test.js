const { JSDOM } = require('jsdom');
const CM = require('../www/parse.js');
const LEDGER = require('../www/ledger.js');
const UPDATE = require('../www/update.js');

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

const bookingJson = JSON.stringify({
  response: 'success',
  days_name: { '2026-12-10': 'Thu', '2026-12-11': 'Fri', '2026-12-12': 'Sat', '2026-12-13': 'Sun' },
  result: [{ villa: 'Condo Citygate P111', '2026-12-10': 'half-checked-bottom', '2026-12-11': 'red', '2026-12-12': 'red', '2026-12-13': 'half-checked-upper' }]
});
const jsonDays = CM.parseBookingJson(bookingJson, 'P111');
assert(jsonDays.length === 4 && jsonDays[0].status === 'Check-in' && jsonDays[1].status === 'Booked' && jsonDays[3].status === 'Check-out', 'json calendar days');

assert(UPDATE.isNewer('1.4.0', '1.3.0'), '1.4.0 is newer than 1.3.0');
assert(!UPDATE.isNewer('1.4.0', '1.4.0'), 'same version is not newer');
assert(!UPDATE.isNewer('1.2.9', '1.3.0'), 'older remote is not newer');
assert(UPDATE.isNewer('1.10.0', '1.9.0'), 'minor versions compare numerically');

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('all passed');
