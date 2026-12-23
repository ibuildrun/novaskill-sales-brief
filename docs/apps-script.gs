/**
 * NovaSkill · Telegram — Google Sheets «Задача 2»
 * Bound to the test-assignment spreadsheet. Web App: doPost (append/state), doGet (health).
 * The Node bot sends a shared secret; the sheet is the database.
 */
const SHEET_NAME = 'Задача 2';
const HEADER = ['№', 'Дата и время', 'Email', 'Telegram', 'Chat ID', 'Message ID', 'Исходный текст'];
const SECRET = 'PASTE_YOUR_SECRET_HERE';

function doGet() {
  return json_({ ok: true, service: 'novaskill-telegram-sheet', time: new Date().toISOString() });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.secret !== SECRET) return json_({ ok: false, error: 'forbidden' });
    if (body.action === 'append') return json_(append_(body.entries || []));
    if (body.action === 'state') return json_(state_(Math.min(Math.max(Number(body.limit) || 0, 0), 50)));
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function getSheet_(ss) {
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME, ss.getSheets().length);
  return sh;
}

function ensureHeader_(sh) {
  const row = sh.getRange(1, 1, 1, HEADER.length).getValues()[0];
  const ok = HEADER.every(function (title, i) { return String(row[i] || '') === title; });
  if (ok) return false;
  sh.getRange(1, 1, 1, HEADER.length).setValues([HEADER]);
  sh.getRange(1, 1, 1, HEADER.length)
    .setFontWeight('bold')
    .setBackground('#14160f')
    .setFontColor('#d9f65a')
    .setVerticalAlignment('middle');
  sh.setFrozenRows(1);
  sh.setRowHeight(1, 34);
  return true;
}

function readNumbers_(sh) {
  const last = sh.getLastRow();
  let max = 0;
  let count = 0;
  if (last >= 2) {
    const vals = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < vals.length; i++) {
      const raw = vals[i][0];
      if (raw === '' || raw === null) continue;
      const n = Number(raw);
      if (isNaN(n)) continue;
      if (n > max) max = n;
      count++;
    }
  }
  return { max: max, count: count, last: last };
}

function append_(entries) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!entries.length) {
    const sh0 = ss.getSheetByName(SHEET_NAME);
    return { ok: true, numbers: [], total: sh0 ? readNumbers_(sh0).count : 0 };
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return { ok: false, error: 'busy' };
  try {
    const sh = getSheet_(ss);
    ensureHeader_(sh);
    const info = readNumbers_(sh);
    const start = info.last + 1;
    const rows = entries.map(function (it, i) {
      return [
        info.max + 1 + i,
        String(it.dateTime || ''),
        String(it.email || ''),
        String(it.telegram || ''),
        Number(it.chatId),
        Number(it.messageId),
        String(it.text || ''),
      ];
    });
    sh.getRange(start, 2, rows.length, 1).setNumberFormat('@');
    sh.getRange(start, 1, rows.length, HEADER.length).setValues(rows);
    const numbers = rows.map(function (r) { return r[0]; });
    return { ok: true, total: info.count + rows.length, numbers: numbers };
  } finally {
    lock.releaseLock();
  }
}

function state_(limit) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) return { ok: true, sheetExists: false, headerOk: false, total: 0, lastRows: [] };
  const header = sh.getRange(1, 1, 1, HEADER.length).getValues()[0];
  const headerOk = HEADER.every(function (t, i) { return String(header[i] || '') === t; });
  const info = readNumbers_(sh);
  let lastRows = [];
  if (limit > 0 && info.last >= 2) {
    const start = Math.max(2, info.last - limit + 1);
    const vals = sh.getRange(start, 1, info.last - start + 1, HEADER.length).getValues();
    lastRows = vals.filter(function (r) { return r.some(function (c) { return c !== '' && c !== null; }); }).map(function (r) {
      return {
        number: Number(r[0]),
        dateTime: String(r[1] || ''),
        email: String(r[2] || ''),
        telegram: String(r[3] || ''),
        chatId: r[4] === '' ? null : Number(r[4]),
        messageId: r[5] === '' ? null : Number(r[5]),
        text: String(r[6] || ''),
      };
    });
  }
  return { ok: true, sheetExists: true, headerOk: headerOk, total: info.count, lastRows: lastRows };
}

/** Run once from the editor to prepare the «Задача 2» sheet and header. */
function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = getSheet_(ss);
  ensureHeader_(sh);
  return 'ok: ' + sh.getName();
}
