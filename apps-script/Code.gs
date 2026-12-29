const SHEET_HABITS = 'Sheet1';
const SHEET_LOG = 'Monthly Log';

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureHabitsSheet_(ss);
  const data = sheet.getDataRange().getValues();
  return jsonOut_({ ok: true, rows: data });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ensureHabitsSheet_(ss);

    if (body.action === 'toggle') {
      // row: 1-based sheet row, col: 2..8 (Mon..Sun)
      const cell = sheet.getRange(body.row, body.col);
      cell.setValue(Boolean(body.checked));
      recalcSheet_(sheet);
      return jsonOut_({ ok: true, rows: sheet.getDataRange().getValues() });
    }

    if (body.action === 'saveNote') {
      const noteRow = findNotesRow_(sheet);
      sheet.getRange(noteRow, body.col).setValue(String(body.note || '').slice(0, 300));
      return jsonOut_({ ok: true, rows: sheet.getDataRange().getValues() });
    }

    if (body.action === 'resetWeek') {
      archiveAndReset_(ss, sheet, body.weekLabel || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'));
      return jsonOut_({ ok: true, rows: sheet.getDataRange().getValues() });
    }

    return jsonOut_({ ok: false, error: 'Unknown action' });
  } finally {
    lock.releaseLock();
  }
}

function ensureHabitsSheet_(ss) {
  let sh = ss.getSheetByName(SHEET_HABITS) || ss.getSheets()[0];
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, 10).setValues([[
      'Habit', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Daily %', 'Status'
    ]]);
    const defaults = [
      ['Water / Hydration', false, false, false, false, false, false, false, 0, 'Pending'],
      ['Workout (20–25 min)', false, false, false, false, false, false, false, 0, 'Pending'],
      ['DSA / Core Study', false, false, false, false, false, false, false, 0, 'Pending'],
      ['Notes / Energy', '', '', '', '', '', '', '', '', '']
    ];
    sh.getRange(2, 1, defaults.length, 10).setValues(defaults);
    sh.getRange(2, 2, 3, 7).insertCheckboxes();
  }
  return sh;
}

function findNotesRow_(sheet) {
  const last = sheet.getLastRow();
  for (let r = 2; r <= last; r++) {
    if (String(sheet.getRange(r, 1).getValue()).toLowerCase().includes('notes')) return r;
  }
  return last;
}

function recalcSheet_(sheet) {
  const notesRow = findNotesRow_(sheet);
  const habitRows = [];
  for (let r = 2; r < notesRow; r++) {
    const label = String(sheet.getRange(r, 1).getValue()).trim();
    if (label) habitRows.push(r);
  }
  if (!habitRows.length) return;

  for (let c = 2; c <= 8; c++) {
    let done = 0;
    for (const r of habitRows) {
      if (sheet.getRange(r, c).getValue() === true) done++;
    }
    const pct = Math.round((done / habitRows.length) * 100);
    sheet.getRange(notesRow, c).setNote(`${pct}% done`);
  }

  for (const r of habitRows) {
    let count = 0;
    for (let c = 2; c <= 8; c++) {
      if (sheet.getRange(r, c).getValue() === true) count++;
    }
    const pct = Math.round((count / 7) * 100);
    const status = count === 7 ? 'Done' : count > 0 ? 'In Progress' : 'Pending';
    sheet.getRange(r, 9).setValue(pct);
    sheet.getRange(r, 10).setValue(status);
  }
}

function archiveAndReset_(ss, sheet, weekLabel) {
  let log = ss.getSheetByName(SHEET_LOG);
  if (!log) {
    log = ss.insertSheet(SHEET_LOG);
    log.appendRow(['Week Ending', 'Avg Habit %', 'Notes Snapshot']);
  }
  const notesRow = findNotesRow_(sheet);
  const habitVals = sheet.getRange(2, 9, Math.max(1, notesRow - 2), 1).getValues().flat();
  const avg = habitVals.length
    ? Math.round(habitVals.reduce((a, b) => a + (Number(b) || 0), 0) / habitVals.length)
    : 0;
  const notes = sheet.getRange(notesRow, 2, 1, 7).getValues().flat().filter(Boolean).join(' | ');
  log.appendRow([weekLabel, avg, notes]);

  for (let r = 2; r < notesRow; r++) {
    if (String(sheet.getRange(r, 1).getValue()).trim()) {
      sheet.getRange(r, 2, 1, 7).setValue(false);
      sheet.getRange(r, 9).setValue(0);
      sheet.getRange(r, 10).setValue('Pending');
    }
  }
  sheet.getRange(notesRow, 2, 1, 7).clearContent();
}

function weeklyAutoResetTrigger() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureHabitsSheet_(ss);
  const label = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  archiveAndReset_(ss, sheet, label);
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}