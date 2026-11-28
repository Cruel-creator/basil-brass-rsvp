/**
 * Basil & Brass: Final headcount -> Google Sheet
 *
 * Setup (about 2 minutes, done once by the Sheet's owner):
 *  1. Open the Google Sheet, then Extensions > Apps Script.
 *  2. Replace everything in Code.gs with this file and set TOKEN below to the
 *     same value as SHEETS_WEBHOOK_TOKEN on Vercel. Save.
 *  3. Deploy > New deployment > type "Web app".
 *     Execute as: Me. Who has access: Anyone. Click Deploy and allow access.
 *  4. Copy the Web app URL into SHEETS_WEBHOOK_URL on Vercel.
 *
 * Each closed event gets its own tab (named after the event ID) with one row per
 * guest, the total and the dietary counts. The "Summary" tab keeps one row per event.
 */

const TOKEN = 'PASTE_SHEETS_WEBHOOK_TOKEN_HERE';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (!data || data.token !== TOKEN) return reply_({ ok: false, error: 'bad token' });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    writeEventTab_(ss, data);
    upsertSummary_(ss, data);
    return reply_({ ok: true });
  } catch (err) {
    return reply_({ ok: false, error: String(err) });
  }
}

/** Lets you open the web app URL in a browser to check it is live. */
function doGet() {
  return reply_({ ok: true, message: 'Basil & Brass headcount sheet is ready.' });
}

function writeEventTab_(ss, d) {
  const name = String(d.eventCode).replace(/[\[\]\*\?\/\\:]/g, '-').slice(0, 90);
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();

  const W = 6;
  const rows = [
    ['Event', d.eventCode + ' - ' + d.eventName, '', '', '', ''],
    ['RSVPs closed', d.closedAtIst, '', '', '', ''],
    ['Venue capacity', d.capacity, '', '', '', ''],
    ['Total headcount', d.total, '', '', '', ''],
    ['', '', '', '', '', ''],
    ['Guest ID', 'Name', 'VIP', 'Status', 'Seats', 'Dietary'],
  ];
  d.guests.forEach(function (g) {
    rows.push([g.guestCode, g.name, g.vip ? 'Yes' : 'No', g.status, g.count, (g.dietary || []).join(', ')]);
  });
  const guestEnd = rows.length;

  rows.push(['', '', '', '', '', '']);
  rows.push(['Dietary requirement', 'Count', '', '', '', '']);
  const dietStart = rows.length;
  const diet = Object.keys(d.dietary || {});
  if (diet.length === 0) rows.push(['None', 0, '', '', '', '']);
  diet.forEach(function (k) { rows.push([k, d.dietary[k], '', '', '', '']); });

  if (d.notes && d.notes.length) {
    rows.push(['', '', '', '', '', '']);
    rows.push(['Notes', '', '', '', '', '']);
    d.notes.forEach(function (n) { rows.push([n, '', '', '', '', '']); });
  }

  sh.getRange(1, 1, rows.length, W).setValues(rows);
  sh.getRange(1, 1, 4, 1).setFontWeight('bold');
  sh.getRange(4, 2).setFontWeight('bold');
  sh.getRange(6, 1, 1, W).setFontWeight('bold').setBackground('#e4eee8');
  sh.getRange(dietStart, 1, 1, 2).setFontWeight('bold').setBackground('#e4eee8');
  sh.autoResizeColumns(1, W);

  // Colour the status column.
  for (let r = 7; r <= guestEnd; r++) {
    const cell = sh.getRange(r, 4);
    const v = cell.getValue();
    if (v === 'ATTENDING') cell.setBackground('#e4eee8');
    else if (v === 'WAITLISTED') cell.setBackground('#fbf1d6');
    else if (v === 'DECLINED') cell.setBackground('#f8e5e1');
  }
}

function upsertSummary_(ss, d) {
  const sh = ss.getSheetByName('Summary') || ss.insertSheet('Summary', 0);
  const header = ['Event ID', 'Event', 'RSVPs closed', 'Capacity', 'Total headcount', 'Attending', 'Waitlisted', 'Declined', 'No reply'];
  if (sh.getLastRow() === 0) {
    sh.appendRow(header);
    sh.getRange(1, 1, 1, header.length).setFontWeight('bold').setBackground('#e4eee8');
  }
  const count = function (s) { return d.guests.filter(function (g) { return g.status === s; }).length; };
  const row = [d.eventCode, d.eventName, d.closedAtIst, d.capacity, d.total,
    count('ATTENDING'), count('WAITLISTED'), count('DECLINED'), count('NO_REPLY')];

  const last = sh.getLastRow();
  const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const i = ids.indexOf(String(d.eventCode));
  if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
  sh.autoResizeColumns(1, header.length);
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
