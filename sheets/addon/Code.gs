/**
 * LLM Price Lens for Google Sheets (Editor add-on).
 * Custom functions: LLMPRICE, LLMCOST, LLMCHEAPEST, RPCHECK.
 * The price table and the US restricted-party lists ship with the add-on (Data.gs), so the add-on
 * needs no network access and only the spreadsheets.currentonly scope.
 */

var PRO_URL = "https://prices.tensorust.com/?channel=sheets";
var PREMIUM_URL = "https://feed.tensorust.com/?channel=sheets";
var AUDIT_URL = "https://spend.tensorust.com/?channel=sheets";
var FIRST_PARTY = ["anthropic", "openai", "google", "deepseek", "mistral", "xai", "cohere", "perplexity"];
var FIELDS = ["input", "output", "cache_read", "batch_input", "batch_output", "name", "provider", "model", "checked"];
var SUFFIXES = ["co", "company", "corp", "corporation", "inc", "incorporated", "ltd", "limited", "llc", "plc", "group", "holding", "holdings", "sa", "ag", "gmbh", "bv", "nv", "pte", "pty", "kk", "the", "technology", "technologies", "tech"];

/**
 * @param {Object} e The onOpen event.
 */
function onOpen(e) {
  SpreadsheetApp.getUi()
    .createAddonMenu()
    .addItem("Add the guide sheet (examples and links)", "addGuideSheet")
    .addItem("Insert the 10 cheapest models here", "insertCheapest")
    .addItem("Insert a restricted-party check for the selection", "insertRpcheck")
    .addToUi();
}

/** @param {Object} e The onInstall event. */
function onInstall(e) {
  onOpen(e);
}

function prices_() { return PRICE_DATA.rows; }
function parties_() { return URP_DATA.index; }

function insertCheapest() {
  SpreadsheetApp.getActiveRange().getCell(1, 1).setFormula("=LLMCHEAPEST(2000, 500, 10)");
}

function insertRpcheck() {
  var sel = SpreadsheetApp.getActiveRange();
  var target = sel.getSheet().getRange(sel.getRow(), sel.getColumn() + sel.getNumColumns());
  target.setFormula("=RPCHECK(" + sel.getA1Notation() + ")");
  target.activate();
}

function addGuideSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var name = "LLM Price Lens";
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  var rows = [
    ["LLM Price Lens for Google Sheets", ""],
    ["Prices as of " + PRICE_DATA.generated + "; restricted-party lists as of " + URP_DATA.generated + ".", ""],
    ["", ""],
    ["Example", "Result"],
    ['=LLMPRICE("gpt-6.2-sol")', "input price, USD per 1M tokens"],
    ['=LLMPRICE("claude-sonnet-5-5", "output")', "output price, USD per 1M tokens"],
    ['=LLMCOST("gemini-3.8-flash", 2000, 500, 10000)', "USD for 10,000 calls of 2,000 in / 500 out tokens"],
    ["=LLMCHEAPEST(2000, 500, 10)", "the 10 cheapest models for that workload"],
    ['=RPCHECK("Huawei Technologies Co., Ltd.")', "DoD 1260H, FCC Covered List, UFLPA, Section 889, BIOSECURE"],
    ["", ""],
    ["Hourly prices and price-change alerts", '=HYPERLINK("' + PRO_URL + '", "LLM Prices Pro")'],
    ["Audit an AI bill (OpenAI, Anthropic, AWS, Google Cloud, Azure exports)", '=HYPERLINK("' + AUDIT_URL + '", "AI Spend audit")'],
    ["Screen subsidiaries and owned companies", '=HYPERLINK("' + PREMIUM_URL + '", "Restricted Parties premium feed")'],
    ["Help", '=HYPERLINK("https://tools.tensorust.com/sheets", "tools.tensorust.com/sheets")']
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows.map(function (r, i) { return i >= 4 && i <= 8 ? ["'" + r[0], r[1]] : r; }));
  for (var i = 5; i <= 9; i++) sh.getRange(i, 3).setFormula(rows[i - 1][0]);
  sh.getRange(4, 3).setValue("Live result");
  sh.getRange(1, 1).setFontSize(14).setFontWeight("bold");
  sh.getRange(4, 1, 1, 3).setFontWeight("bold");
  sh.setColumnWidth(1, 430); sh.setColumnWidth(2, 380); sh.setColumnWidth(3, 300);
  sh.activate();
}

// ---- LLM prices ----

function rowToModel_(r) {
  return { provider: r[0], model: r[1], name: r[2], aliases: r[3] ? r[3].split("|") : [], status: r[4],
    input: r[5], output: r[6], cache_read: r[7], batch_input: r[8], batch_output: r[9], checked: r[10] };
}

function blended_(m) { return m.input == null || m.output == null ? Infinity : (3 * m.input + m.output) / 4; }

function findModel_(rows, q) {
  var k = String(q || "").trim().toLowerCase();
  if (!k) return null;
  var hits = [];
  for (var i = 0; i < rows.length; i++) {
    var m = rowToModel_(rows[i]);
    var ids = [m.model].concat(m.aliases).map(function (s) { return s.toLowerCase(); });
    ids = ids.concat(ids.filter(function (s) { return /-\d{8}$/.test(s); }).map(function (s) { return s.replace(/-\d{8}$/, ""); }));
    var match = ids.indexOf(k) >= 0 || m.name.toLowerCase() === k ||
      ids.some(function (id) { return id.slice(id.lastIndexOf("/") + 1) === k; });
    if (match) hits.push(m);
  }
  hits.sort(function (a, b) {
    return (FIRST_PARTY.indexOf(b.provider) >= 0) - (FIRST_PARTY.indexOf(a.provider) >= 0) ||
      (a.status === "retired") - (b.status === "retired") || blended_(a) - blended_(b);
  });
  return hits[0] || null;
}

function map_(v, fn) {
  if (Array.isArray(v)) return v.map(function (row) { return Array.isArray(row) ? row.map(fn) : fn(row); });
  return fn(v);
}

/**
 * Price of an LLM in USD per 1M tokens.
 *
 * @param {string|Array} model Model id or name, e.g. "gpt-6.2-sol", "claude-opus-5-5", "gemini 3.8 flash". Accepts a range.
 * @param {string} field "input" (default), "output", "cache_read", "batch_input", "batch_output", "name", "provider", "model" or "checked".
 * @return Price in USD per 1M tokens, or the requested text field.
 * @customfunction
 */
function LLMPRICE(model, field) {
  var f = String(field || "input").toLowerCase();
  if (FIELDS.indexOf(f) < 0) throw new Error("field must be one of " + FIELDS.join(", "));
  var rows = prices_();
  return map_(model, function (q) {
    if (q === "" || q == null) return "";
    var m = findModel_(rows, q);
    if (!m) return "not found";
    var v = m[f];
    return v == null ? "n/a" : v;
  });
}

/**
 * Cost in USD of LLM calls from token counts.
 *
 * @param {string|Array} model Model id or name. Accepts a range.
 * @param {number} input_tokens Input tokens per call.
 * @param {number} output_tokens Output tokens per call.
 * @param {number} calls Number of calls (default 1).
 * @return Cost in USD.
 * @customfunction
 */
function LLMCOST(model, input_tokens, output_tokens, calls) {
  var tin = Number(input_tokens) || 0, tout = Number(output_tokens) || 0, n = calls === "" || calls == null ? 1 : Number(calls);
  var rows = prices_();
  return map_(model, function (q) {
    if (q === "" || q == null) return "";
    var m = findModel_(rows, q);
    if (!m) return "not found";
    if (m.input == null || m.output == null) return "n/a";
    return ((tin * m.input + tout * m.output) / 1e6) * n;
  });
}

/**
 * The cheapest models for a workload, from the major providers.
 *
 * @param {number} input_tokens Input tokens per call.
 * @param {number} output_tokens Output tokens per call.
 * @param {number} count How many models (default 10, max 50).
 * @return A table: model, provider, input $/1M, output $/1M, cost per call.
 * @customfunction
 */
function LLMCHEAPEST(input_tokens, output_tokens, count) {
  var tin = Number(input_tokens) || 0, tout = Number(output_tokens) || 0;
  var k = Math.min(50, Math.max(1, Number(count) || 10));
  var out = prices_().map(rowToModel_).filter(function (m) {
    return m.status !== "retired" && FIRST_PARTY.indexOf(m.provider) >= 0 && m.input != null && m.output != null;
  }).map(function (m) {
    return [m.name, m.provider, m.input, m.output, (tin * m.input + tout * m.output) / 1e6];
  }).sort(function (a, b) { return a[4] - b[4]; }).slice(0, k);
  return [["Model", "Provider", "Input $/1M", "Output $/1M", "Cost per call"]].concat(out);
}

// ---- Restricted parties ----

function fold_(s) {
  return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9一-鿿]+/g, " ").trim();
}

function core_(s) {
  var w = fold_(s).split(" ").filter(String);
  while (w.length > 1 && SUFFIXES.indexOf(w[w.length - 1]) >= 0) w.pop();
  while (w.length > 1 && w[0] === "the") w.shift();
  return w.join(" ");
}

/**
 * Checks a company name against US restricted-party lists: DoD 1260H Chinese military companies,
 * FCC Covered List, DHS UFLPA Entity List, FAR Section 889 and BIOSECURE. Legal suffixes are ignored.
 * A name match is a lead to review, not a legal determination. Subsidiaries and companies owned
 * by listed parties are not on these lists.
 *
 * @param {string|Array} name Company name. Accepts a range.
 * @return "LISTED: <list>: <listed name>" or "No match on free lists".
 * @customfunction
 */
function RPCHECK(name) {
  var index = parties_();
  return map_(name, function (q) {
    if (q === "" || q == null) return "";
    var hits = index[core_(q)];
    return hits && hits.length ? "LISTED: " + hits.join("; ") : "No match on free lists";
  });
}
