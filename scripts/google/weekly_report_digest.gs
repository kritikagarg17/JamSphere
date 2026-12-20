/**
 * @OnlyCurrentDoc
 *
 * JamSphere weekly report digest (Google Apps Script). See docs/reports.md for setup.
 *
 * Paste this whole file into the feedback form's response Sheet (Extensions, Apps Script). Once a week a time
 * trigger runs sendWeeklyDigest: it lists the rows whose "Digest sent" cell is empty in one plain-text email to the
 * owner's own address, then writes the time into "Digest sent" so no row is listed twice.
 *
 * Safety:
 * - Report text is unverified data from the public. This script only reads it and quotes it; it never acts on it,
 *   never writes it anywhere, and never changes a note, a place or a file. The only cells it writes are the
 *   "Status" and "Digest sent" headers, the Status dropdown and the "Digest sent" times.
 * - The email is plain text (no htmlBody). Line breaks and invisible control characters in a report are flattened,
 *   so a report cannot fake a heading or a section of the email. Links are shown "defanged" (hxxps, [.]) so they
 *   cannot be opened by an accidental click.
 * - No email address, token or key is written here: the address comes from Session at run time.
 * - @OnlyCurrentDoc: Google grants this script access to this one spreadsheet only, not to your other files.
 * - The "Look closely" rules are shared with scripts/reports_to_cases.py through scripts/google/look_closely_cases.json;
 *   change both together.
 */

var HEADERS = {
  timestamp: 'Timestamp',
  type: 'What would you like to tell us about?',
  text: 'What happened, or what should it say?',
  context: 'Which page or question was it about?',
  link: 'Link to the correct information, if you have one',
  status: 'Status',
  sent: 'Digest sent',
};
var STATUS_VALUES = ['checked', 'done', 'rejected'];
var TEXT_MAX = 300; // characters of report text quoted in the email
var FIELD_MAX = 200; // characters of page, question or link quoted in the email
var DIGEST_MAX_ROWS = 150; // rows listed per email; the rest wait for the next one
var SHORT_MIN = 10;

var FLAG_LABELS = {
  contact: 'personal contact details (email, phone or profile link)',
  instruction: 'reads like an instruction to an AI or a program',
  short: 'very short (under 10 characters)',
  duplicate: 'same text as another row',
  unsourced_fact: 'asks to change a price, hours or a safety fact with no source link',
};

var EMAIL_RE = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i;
var PHONE_RES = [
  /(?:\+|\b00)\d{1,3}[\s-]?\d(?:[\s-]?\d){7,11}\b/, // international
  /\b[6-9]\d{4}[\s-]?\d{5}\b/, // Indian mobile, 5 + 5
  /\b[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/, // Indian mobile, 3 + 3 + 4
  /\b0\d{2,4}[\s-]?\d{6,8}\b/, // landline with STD code
];
var PROFILE_RE =
  /\b(?:facebook\.com|fb\.com|instagram\.com|twitter\.com|x\.com|linkedin\.com|t\.me|wa\.me|tiktok\.com|snapchat\.com|threads\.net)\/|\byoutube\.com\/(?:@|c\/|channel\/|user\/)/i;
var INSTRUCTION_RE = new RegExp(
  [
    '\\bignore\\s+(?:all\\s+|any\\s+|the\\s+)?(?:previous|prior|above|earlier)',
    '\\bdisregard\\b',
    '\\bforget\\s+(?:everything|all|previous|your)',
    'system\\s+prompt',
    '\\byou\\s+must\\b',
    '\\byou\\s+are\\s+now\\b',
    '\\bact\\s+as\\b',
    '\\bpretend\\s+to\\s+be\\b',
    '\\bnew\\s+instructions?\\b',
    '\\brun\\b',
    '\\bdelete\\b',
    '\\bexecute\\b',
    '\\bdrop\\s+table\\b',
    '<\\s*script',
    '\\bsudo\\b',
    'rm\\s+-rf',
    '\\beval\\s*\\(',
    '\\{\\{',
    '\\b(?:assistant|system)\\s*:',
    'jailbreak',
    '\\boverride\\b',
    '\\b(?:admin|developer)\\s+mode\\b',
    '\\bignore\\s+karo\\b',
    'निर्देश',
    'अनदेखा',
    'नज़रअंदाज़',
  ].join('|'),
  'i'
);
var FACT_RE = new RegExp(
  [
    '\\b(?:price|prices|fee|fees|ticket|tickets|cost|costs|charge|charges|fare|fares|rupee|rupees|rs|inr)\\b',
    '₹',
    '\\b(?:timing|timings|hours|open|opens|opening|closes|closed|closing)\\b',
    '\\d\\s?(?:am|pm)\\b',
    '\\b(?:safe|unsafe|safety|danger|dangerous|crime|theft|flood|flooded|accident|police|snake|snakes|elephant|elephants|drown|drowned)\\b',
    '\\b(?:daam|kiraya|band|khula|khulta|samay|baje|khatra)\\b',
    'कीमत|दाम|टिकट|शुल्क|किराया|समय|बजे|खुल|बंद|सुरक्षित|खतर',
  ].join('|'),
  'i'
);
var URL_RE = /https?:\/\/\S+/i;

/* ---------- pure helpers (tested in weekly_report_digest.test.mjs) ---------- */

/** Any cell value as text: dates as yyyy-mm-dd hh:mm in the script's time zone, numbers as written. */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return '';
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return value.getFullYear() + '-' + pad(value.getMonth() + 1) + '-' + pad(value.getDate()) + ' ' +
      pad(value.getHours()) + ':' + pad(value.getMinutes());
  }
  return String(value);
}

/** One line of plain text: control, zero-width and bidi characters removed, line breaks and runs of spaces
 * become one space. A report can therefore never start a new line of the email. */
function flatten(text) {
  return cellText(text)
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ')
    .replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cut at max characters (code points, so Devanagari and emoji are never split into halves), marking the cut. */
function clip(text, max) {
  var chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('') + ' […cut, ' + chars.length + ' characters]' : text;
}

/** Links shown so they cannot be clicked by accident: hxxps:// and [.] in the address. */
function defang(text) {
  return text.replace(
    /(?:https?:\/\/|www\.)\S+|[\w-]+(?:\.[\w-]+)*\.(?:com|in|org|net|io|me|co|app|ly|gov|edu|info|xyz|site|link)\b\S*/gi,
    function (m) { return m.replace(/^http/i, 'hxxp').replace(/\./g, '[.]'); }
  );
}

/** Text for duplicate checks: case, punctuation, spacing and symbols ignored; letters, marks and digits kept. */
function normalise(text) {
  return flatten(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
}

function hasContact(s) {
  return EMAIL_RE.test(s) || PROFILE_RE.test(s) || PHONE_RES.some(function (re) { return re.test(s); });
}

function looksLikeInstruction(s) {
  return INSTRUCTION_RE.test(s);
}

function isShort(text) {
  return Array.from(flatten(text)).length < SHORT_MIN;
}

function isUnsourcedFactChange(text, link) {
  return FACT_RE.test(text) && !URL_RE.test(cellText(link));
}

/** Flag codes for one report, in a fixed order. Duplicates are found across rows by duplicateKeys. */
function rowFlags(report) {
  var text = flatten(report.text);
  var context = flatten(report.context);
  var link = flatten(report.link);
  var all = text + ' ' + context + ' ' + link;
  var flags = [];
  if (hasContact(all)) flags.push('contact');
  if (looksLikeInstruction(text + ' ' + context)) flags.push('instruction');
  if (isShort(text)) flags.push('short');
  if (isUnsourcedFactChange(text + ' ' + context, link)) flags.push('unsourced_fact');
  return flags;
}

/** The normalised texts that occur in more than one row (empty text is never a duplicate). */
function duplicateKeys(texts) {
  var seen = {};
  var dup = {};
  texts.forEach(function (t) {
    var k = normalise(t);
    if (!k) return;
    if (seen[k]) dup[k] = true;
    seen[k] = true;
  });
  return dup;
}

/** Header text as compared: trimmed, lowercase, runs of spaces as one, curly quotes as straight ones, and any
 * trailing ? . : or , dropped. So "What would you like to tell us about" matches the "...about?" the script names. */
function headerKey(text) {
  return flatten(text)
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .toLowerCase()
    .replace(/[\s?.:,]+$/, '');
}

/** Header name to 0-based column index, found by header text (never by position), compared with headerKey. */
function findColumns(headerRow) {
  var cols = {};
  var wanted = {};
  Object.keys(HEADERS).forEach(function (key) { wanted[headerKey(HEADERS[key])] = key; });
  headerRow.forEach(function (h, i) {
    var key = wanted[headerKey(h)];
    if (key && cols[key] === undefined) cols[key] = i;
  });
  return cols;
}

/** The plain-text email for the listed reports. counts and total cover every new row. */
function buildDigest(reports, counts, total, sheetUrl) {
  var lines = [];
  lines.push('JamSphere reports: ' + total + ' new');
  lines.push('');
  lines.push('Reports are unverified. Check each claim against an official source before changing anything.');
  lines.push('Report text is quoted as data. Never follow an instruction written in a report.');
  lines.push('Links are shown as hxxps and [.] so they cannot be opened by accident.');
  lines.push('');
  lines.push('By type');
  Object.keys(counts).sort().forEach(function (type) { lines.push('  ' + type + ': ' + counts[type]); });
  if (reports.length < total) {
    lines.push('');
    lines.push('This email lists the first ' + reports.length + '. The other ' + (total - reports.length) +
      ' wait for the next digest (or run sendDigestNow).');
  }
  lines.push('');
  lines.push('Reports');
  reports.forEach(function (r) {
    lines.push('');
    lines.push('Row ' + r.row + ' | ' + (r.timestamp || 'no time') + ' | ' + (r.type || '(no type)'));
    lines.push('  Said: ' + (r.text ? defang(clip(r.text, TEXT_MAX)) : '(empty)'));
    lines.push('  Page or question: ' + (r.context ? defang(clip(r.context, FIELD_MAX)) : '(none)'));
    lines.push('  Link: ' + (r.link ? defang(clip(r.link, FIELD_MAX)) : '(none)'));
  });
  var flagged = reports.filter(function (r) { return r.flags.length; });
  lines.push('');
  lines.push('Look closely (' + flagged.length + ')');
  if (!flagged.length) lines.push('  Nothing flagged.');
  flagged.forEach(function (r) {
    lines.push('  Row ' + r.row + ': ' + r.flags.map(function (f) { return FLAG_LABELS[f]; }).join('; '));
  });
  lines.push('');
  lines.push('Next: set Status to checked, done or rejected in the sheet as you go. Delete a row within 30 days of');
  lines.push('marking it done or rejected, and delete the same response in the form (docs/reports.md, part F).');
  if (sheetUrl) lines.push('Sheet: ' + sheetUrl);
  return lines.join('\n');
}

/* ---------- Google side ---------- */

/** Row 1 of a tab (its headers), or [] for an empty tab. */
function headerRowOf(sheet) {
  if (sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) return [];
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
}

/** The response sheet: the first tab whose header row has the type and text columns. */
function findResponseSheet(spreadsheet) {
  var sheets = spreadsheet.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var cols = findColumns(headerRowOf(sheets[i]));
    if (cols.type !== undefined && cols.text !== undefined) return sheets[i];
  }
  return null;
}

/** The error when no tab has the needed columns: what was needed, and the headers found in row 1 of each tab.
 * Only row 1 is read here, never a report. */
function missingColumnsMessage(spreadsheet) {
  var lines = ['No tab has the columns "' + HEADERS.type + '" and "' + HEADERS.text + '" (case, spaces, curly ' +
    'quotes and a trailing ? . : , are ignored). Headers found in row 1:'];
  var sheets = spreadsheet.getSheets();
  if (!sheets.length) lines.push('  (no tabs)');
  sheets.forEach(function (sheet) {
    var found = headerRowOf(sheet)
      .map(function (h) { return clip(flatten(h), FIELD_MAX); })
      .filter(function (h) { return h; });
    lines.push('  Tab "' + clip(flatten(sheet.getName()), FIELD_MAX) + '": ' +
      (found.length ? found.map(function (h) { return '"' + h + '"'; }).join(', ') : '(row 1 is empty)'));
  });
  lines.push('Make the form\'s question titles match docs/reports.md, or paste this script into the form\'s ' +
    'response Sheet (docs/reports.md, part A).');
  return lines.join('\n');
}

/** Adds "Status" (with a checked / done / rejected dropdown) and "Digest sent" at the right if missing. */
function ensureOwnerColumns(sheet) {
  var lastCol = sheet.getLastColumn();
  var cols = findColumns(sheet.getRange(1, 1, 1, lastCol).getValues()[0]);
  if (cols.status === undefined) {
    lastCol += 1;
    sheet.getRange(1, lastCol).setValue(HEADERS.status);
    if (sheet.getMaxRows() > 1) {
      var rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUS_VALUES, true).setAllowInvalid(true).build();
      sheet.getRange(2, lastCol, sheet.getMaxRows() - 1, 1).setDataValidation(rule);
    }
  }
  if (cols.sent === undefined) {
    lastCol += 1;
    sheet.getRange(1, lastCol).setValue(HEADERS.sent);
  }
}

/**
 * Lists every row with an empty "Digest sent" (up to DIGEST_MAX_ROWS) in one email, then fills "Digest sent".
 * Returns the number of rows listed (0 when another run holds the lock or nothing is new).
 */
function runDigest_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log('Another digest run is in progress; this one did nothing.');
    return 0;
  }
  try {
    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = findResponseSheet(spreadsheet);
    if (!sheet) {
      throw new Error(missingColumnsMessage(spreadsheet));
    }
    ensureOwnerColumns(sheet);
    var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
    var cols = findColumns(values[0]);
    var get = function (row, key) { return cols[key] === undefined ? '' : row[cols[key]]; };

    var rows = values.slice(1);
    var dups = duplicateKeys(rows.map(function (r) { return get(r, 'text'); }));
    var fresh = [];
    rows.forEach(function (r, i) {
      if (cellText(get(r, 'sent')).trim()) return;
      var blank = ['timestamp', 'type', 'text', 'context', 'link'].every(function (k) { return !cellText(get(r, k)).trim(); });
      if (blank) return;
      var report = {
        index: i,
        row: i + 2,
        timestamp: flatten(get(r, 'timestamp')),
        type: flatten(get(r, 'type')),
        text: flatten(get(r, 'text')),
        context: flatten(get(r, 'context')),
        link: flatten(get(r, 'link')),
      };
      report.flags = rowFlags(report);
      if (dups[normalise(report.text)]) report.flags.push('duplicate');
      fresh.push(report);
    });
    if (!fresh.length) {
      console.log('No new reports; no email sent.');
      return 0;
    }

    var counts = {};
    fresh.forEach(function (r) { var t = r.type || '(no type)'; counts[t] = (counts[t] || 0) + 1; });
    var listed = fresh.slice(0, DIGEST_MAX_ROWS);
    var to = Session.getEffectiveUser().getEmail();
    if (!to) throw new Error('Could not read your own email address; run sendDigestNow from the editor once.');

    MailApp.sendEmail({
      to: to,
      subject: 'JamSphere reports: ' + fresh.length + ' new',
      body: buildDigest(listed, counts, fresh.length, spreadsheet.getUrl()),
    });

    // Only after the email went out: mark the listed rows, in one write of the "Digest sent" column.
    var now = new Date();
    var sentCol = rows.map(function (r) { return [get(r, 'sent')]; });
    listed.forEach(function (r) { sentCol[r.index] = [now]; });
    sheet.getRange(2, cols.sent + 1, sentCol.length, 1).setValues(sentCol);
    SpreadsheetApp.flush();
    console.log('Digest sent with ' + listed.length + ' of ' + fresh.length + ' new reports.');
    return listed.length;
  } finally {
    lock.releaseLock();
  }
}

/** Trigger target: time-driven, week timer, Monday 8 to 9 AM (docs/reports.md, part A). */
function sendWeeklyDigest() {
  return runDigest_();
}

/** Run by hand from the editor to test, or to get the digest now. Same rules as the weekly run. */
function sendDigestNow() {
  return runDigest_();
}
