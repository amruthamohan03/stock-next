/**
 * GPCN Stock — Google Sheet relay.
 *
 * Paste this into Extensions → Apps Script of the sync spreadsheet, then
 * follow sheet-relay/README.md. It is the phone's backend when the office PC
 * can't be reached, and the hand-off point for the PC's sync worker:
 *
 *   phone ──submit──► Inbox tab ◄──pull / ack── PC worker ──► PostgreSQL
 *   phone ◄─snapshot── Items/Stock/… tabs ◄──publish── PC worker
 *
 * PostgreSQL stays the source of truth. Nothing here changes stock; rows sit in
 * Inbox as PENDING until the worker validates and applies them, then they are
 * marked APPLIED (with the new transaction id) or ERROR (with the reason).
 *
 * Script properties (Project Settings → Script properties):
 *   RELAY_SECRET  same value as RELAY_SECRET in the stock app's .env
 *   WORKER_KEY    same value as SHEET_RELAY_KEY in the stock app's .env
 */

var INBOX = "Inbox";
var INBOX_HEADERS = [
  "uuid", "submitted_at", "source", "user_id", "username",
  "item", "kept_at", "department", "type", "date", "qty",
  "issued_to", "register", "page_no", "item_status", "remarks",
  "status", "message", "transaction_id", "applied_at", "ids",
];

/** Read-only tabs the worker rewrites on every sync. */
var LISTS = {
  Items: ["key", "item", "group", "has_ledger"],
  Stock: ["key", "item", "location", "balance", "group"],
  Departments: ["id", "name"],
  Locations: ["id", "name"],
  Registers: ["id", "name"],
  Groups: ["id", "name"],
};

var TYPES = ["RECEIPT", "ISSUE", "ADJUSTMENT"];
var STATUSES = ["WORKING", "NOT_WORKING", "CONDEMNED"];

/* ------------------------------------------------------------------ entry */

function doGet() {
  return json_({ success: true, message: "GPCN Stock relay is running.", syncedAt: syncedAt_() });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return json_({ success: false, message: "The request was not valid JSON." });
  }

  try {
    var action = String(body.action || "");
    var workerActions = { pull: pull_, ack: ack_, publish: publish_ };
    var phoneActions = { submit: submit_, snapshot: snapshot_, mine: mine_ };

    if (workerActions[action]) {
      var key = PropertiesService.getScriptProperties().getProperty("WORKER_KEY");
      if (!key || body.key !== key) return json_({ success: false, status: 401, message: "Wrong worker key." });
      return json_(workerActions[action](body));
    }
    if (phoneActions[action]) {
      var user = verifyToken_(body.token);
      if (!user) {
        return json_({
          success: false,
          status: 401,
          message: "Your remote access has expired. Open the app once on the college Wi-Fi to renew it.",
        });
      }
      return json_(phoneActions[action](body, user));
    }
    return json_({ success: false, message: "Unknown action: " + action });
  } catch (err) {
    return json_({ success: false, message: "The relay hit an error: " + err.message });
  }
}

/* ----------------------------------------------------------- phone actions */

/** Queue entries from the phone. Re-sending the same uuid is a no-op. */
function submit_(body, user) {
  var entries = body.entries || [];
  if (!entries.length) return { success: true, message: "Nothing to send.", accepted: [] };

  return withLock_(function () {
    var sheet = inbox_();
    var known = {};
    uuidColumn_(sheet).forEach(function (u) { known[u] = true; });

    var rows = [];
    var accepted = [];
    entries.forEach(function (en) {
      var uuid = String(en.uuid || "");
      if (!uuid) return;
      accepted.push(uuid);
      if (known[uuid]) return;
      known[uuid] = true;
      rows.push([
        uuid, new Date(), "APP", user.uid, user.username,
        en.item || "", en.kept_at || "", en.department || "", en.type || "", en.date || "", en.qty,
        en.issued_to || "", en.register || "", en.page_no || "", en.item_status || "", en.remarks || "",
        "PENDING", "Waiting for the office PC to sync", "", "", JSON.stringify(en.ids || {}),
      ]);
    });
    if (rows.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, INBOX_HEADERS.length).setValues(rows);
    }
    return {
      success: true,
      message: rows.length === 1 ? "Entry sent." : rows.length + " entries sent.",
      accepted: accepted,
    };
  });
}

/** Dropdown data and stock levels, as last published by the worker. */
function snapshot_() {
  var out = { success: true, message: "", syncedAt: syncedAt_() };
  Object.keys(LISTS).forEach(function (name) {
    out[name.toLowerCase()] = readList_(name);
  });
  return out;
}

/** This user's latest submissions and what became of them. */
function mine_(body, user) {
  var sheet = inbox_();
  var last = sheet.getLastRow();
  if (last < 2) return { success: true, message: "", rows: [] };
  var values = sheet.getRange(2, 1, last - 1, INBOX_HEADERS.length).getValues();
  var col = colIndex_();
  var rows = [];
  for (var i = values.length - 1; i >= 0 && rows.length < 50; i--) {
    var r = values[i];
    if (String(r[col.user_id]) !== String(user.uid)) continue;
    rows.push({
      uuid: String(r[col.uuid]),
      submitted_at: iso_(r[col.submitted_at]),
      item: String(r[col.item]),
      type: String(r[col.type]),
      qty: r[col.qty],
      date: day_(r[col.date]),
      status: String(r[col.status] || "PENDING"),
      message: String(r[col.message] || ""),
      transaction_id: r[col.transaction_id] || null,
    });
  }
  return { success: true, message: "", rows: rows };
}

/* ---------------------------------------------------------- worker actions */

/**
 * Rows the worker should apply: PENDING ones, plus rows typed straight into
 * the Sheet (status blank) — those get a uuid and source SHEET here.
 */
function pull_() {
  return withLock_(function () {
    var sheet = inbox_();
    var last = sheet.getLastRow();
    if (last < 2) return { success: true, message: "", rows: [] };
    var range = sheet.getRange(2, 1, last - 1, INBOX_HEADERS.length);
    var values = range.getValues();
    var col = colIndex_();
    var rows = [];
    var touched = false;

    values.forEach(function (r) {
      var status = String(r[col.status] || "").trim().toUpperCase();
      var hasContent = String(r[col.item] || "").trim() !== "" || String(r[col.qty]).trim() !== "";
      if (status && status !== "PENDING") return;
      if (!hasContent) return;
      if (!r[col.uuid]) {
        r[col.uuid] = Utilities.getUuid();
        r[col.source] = r[col.source] || "SHEET";
        r[col.submitted_at] = r[col.submitted_at] || new Date();
        touched = true;
      }
      if (!status) {
        r[col.status] = "PENDING";
        touched = true;
      }
      var ids = {};
      try { ids = JSON.parse(r[col.ids] || "{}"); } catch (err) { ids = {}; }
      rows.push({
        uuid: String(r[col.uuid]),
        source: String(r[col.source] || "SHEET"),
        user_id: r[col.user_id] || null,
        username: String(r[col.username] || ""),
        item: String(r[col.item] || ""),
        kept_at: String(r[col.kept_at] || ""),
        department: String(r[col.department] || ""),
        type: String(r[col.type] || ""),
        date: day_(r[col.date]),
        qty: r[col.qty],
        issued_to: String(r[col.issued_to] || ""),
        register: String(r[col.register] || ""),
        page_no: String(r[col.page_no] || ""),
        item_status: String(r[col.item_status] || ""),
        remarks: String(r[col.remarks] || ""),
        ids: ids,
      });
    });

    if (touched) range.setValues(values);
    return { success: true, message: "", rows: rows };
  });
}

/** Results from the worker: [{ uuid, status: APPLIED|ERROR, message, transaction_id }]. */
function ack_(body) {
  var results = body.results || [];
  if (!results.length) return { success: true, message: "", updated: 0 };

  return withLock_(function () {
    var sheet = inbox_();
    var uuids = uuidColumn_(sheet);
    var col = colIndex_();
    var updated = 0;
    results.forEach(function (res) {
      var i = uuids.indexOf(String(res.uuid));
      if (i < 0) return;
      var row = i + 2;
      sheet.getRange(row, col.status + 1, 1, 4).setValues([[
        res.status, res.message || "", res.transaction_id || "", new Date(),
      ]]);
      updated++;
    });
    return { success: true, message: "", updated: updated };
  });
}

/** Replace the read-only tabs with what is in PostgreSQL right now. */
function publish_(body) {
  return withLock_(function () {
    Object.keys(LISTS).forEach(function (name) {
      var rows = body[name.toLowerCase()];
      if (!rows) return;
      var headers = LISTS[name];
      var sheet = ensureSheet_(name, headers);
      var last = sheet.getLastRow();
      if (last > 1) sheet.getRange(2, 1, last - 1, headers.length).clearContent();
      if (rows.length) {
        var values = rows.map(function (o) {
          return headers.map(function (h) { return o[h] === undefined || o[h] === null ? "" : o[h]; });
        });
        sheet.getRange(2, 1, values.length, headers.length).setValues(values);
      }
    });
    var meta = ensureSheet_("Sync", ["key", "value"]);
    meta.getRange(2, 1, 1, 2).setValues([["synced_at", body.syncedAt || new Date().toISOString()]]);
    return { success: true, message: "Published." };
  });
}

/* -------------------------------------------------------------- one-time setup */

/**
 * Run once from the editor (select "setup" → Run). Creates every tab, freezes
 * the headers and puts dropdowns on the Inbox columns people fill by hand.
 * Safe to run again.
 */
function setup() {
  var sheet = ensureSheet_(INBOX, INBOX_HEADERS);
  Object.keys(LISTS).forEach(function (name) { ensureSheet_(name, LISTS[name]); });
  ensureSheet_("Sync", ["key", "value"]);

  var ss = SpreadsheetApp.getActive();
  var col = colIndex_();
  var rows = sheet.getMaxRows() - 1;
  var fromList = function (tab, column) {
    return SpreadsheetApp.newDataValidation()
      .requireValueInRange(ss.getSheetByName(tab).getRange(column + "2:" + column), true)
      .setAllowInvalid(false)
      .build();
  };
  var fromValues = function (values) {
    return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build();
  };

  sheet.getRange(2, col.item + 1, rows).setDataValidation(fromList("Items", "B"));
  sheet.getRange(2, col.kept_at + 1, rows).setDataValidation(fromList("Locations", "B"));
  sheet.getRange(2, col.department + 1, rows).setDataValidation(fromList("Departments", "B"));
  sheet.getRange(2, col.issued_to + 1, rows).setDataValidation(fromList("Locations", "B"));
  sheet.getRange(2, col.register + 1, rows).setDataValidation(fromList("Registers", "B"));
  sheet.getRange(2, col.type + 1, rows).setDataValidation(fromValues(TYPES));
  sheet.getRange(2, col.item_status + 1, rows).setDataValidation(fromValues(STATUSES));
  sheet.getRange(2, col.date + 1, rows).setNumberFormat("yyyy-mm-dd");

  // Columns only the relay and worker fill: grey them so nobody types there.
  [col.uuid, col.submitted_at, col.source, col.user_id, col.status, col.message,
   col.transaction_id, col.applied_at, col.ids].forEach(function (c) {
    sheet.getRange(1, c + 1, sheet.getMaxRows()).setBackground("#eef0f4");
  });
  sheet.hideColumns(col.ids + 1);
  Logger.log("Setup complete.");
}

/* ----------------------------------------------------------------- helpers */

function verifyToken_(token) {
  var secret = PropertiesService.getScriptProperties().getProperty("RELAY_SECRET");
  if (!secret || !token) return null;
  var parts = String(token).split(".");
  if (parts.length !== 3) return null;
  var sig = Utilities.computeHmacSha256Signature(parts[0] + "." + parts[1], secret);
  var expected = Utilities.base64EncodeWebSafe(sig).replace(/=+$/, "");
  if (expected !== parts[2]) return null;
  var payload;
  try {
    var padded = parts[1] + "===".slice((parts[1].length + 3) % 4);
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString());
  } catch (err) {
    return null;
  }
  if (payload.aud !== "sheet-relay") return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  return payload;
}

function inbox_() {
  return ensureSheet_(INBOX, INBOX_HEADERS);
}

function ensureSheet_(name, headers) {
  var ss = SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  var first = sheet.getRange(1, 1, 1, headers.length);
  if (first.getValues()[0].join("|") !== headers.join("|")) {
    first.setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function colIndex_() {
  var out = {};
  INBOX_HEADERS.forEach(function (h, i) { out[h] = i; });
  return out;
}

function uuidColumn_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); });
}

function readList_(name) {
  var headers = LISTS[name];
  var sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues().map(function (r) {
    var o = {};
    headers.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
}

function syncedAt_() {
  var sheet = SpreadsheetApp.getActive().getSheetByName("Sync");
  return sheet ? String(sheet.getRange(2, 2).getValue() || "") : "";
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function day_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd");
  return String(v || "").trim();
}

function iso_(v) {
  return v instanceof Date ? v.toISOString() : String(v || "");
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
