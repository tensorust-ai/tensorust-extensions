/**
 * LLM Price Lens + Restricted Party Check for Google Sheets.
 * Custom functions: LLMPRICE, LLMCOST, LLMCHEAPEST, RPCHECK, LLMAUDIT.
 * Data: public LLM price table and the free US Restricted Parties lists, cached for 6 hours.
 */

var PRICES_URL = "https://raw.githubusercontent.com/Mattbusel/llm-prices/main/prices.json";
var URP_URL = "https://github.com/Mattbusel/us-restricted-parties/releases/latest/download/all.jsonl";
var PRO_URL = "https://prices.tensorust.com/?channel=sheets";
var PREMIUM_URL = "https://feed.tensorust.com/?channel=sheets";
var AUDIT_URL = "https://spend.tensorust.com/audit?channel=sheets";
var FIRST_PARTY = ["anthropic", "openai", "google", "deepseek", "mistral", "xai", "cohere", "perplexity"];
var FIELDS = ["input", "output", "cache_read", "batch_input", "batch_output", "name", "provider", "model", "checked"];
var SUFFIXES = ["co", "company", "corp", "corporation", "inc", "incorporated", "ltd", "limited", "llc", "plc", "group", "holding", "holdings", "sa", "ag", "gmbh", "bv", "nv", "pte", "pty", "kk", "the", "technology", "technologies", "tech"];
var CACHE_SECONDS = 6 * 3600;
var CHUNK = 90000;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("LLM Price Lens")
    .addItem("Audit my AI bill (free, uses this sheet)", "auditBill_")
    .addItem("Hourly prices and alerts (LLM Prices Pro)", "openPro_")
    .addItem("Screen subsidiaries and owned companies (premium feed)", "openPremium_")
    .addToUi();
}

function openPro_() { openUrl_(PRO_URL); }
function openPremium_() { openUrl_(PREMIUM_URL); }

function openUrl_(url) {
  var html = HtmlService.createHtmlOutput('<script>window.open(' + JSON.stringify(url) + ');google.script.host.close();</script>').setWidth(10).setHeight(10);
  SpreadsheetApp.getUi().showModalDialog(html, "Opening...");
}

// ---- cache helpers (CacheService values are capped at 100 KB, so large values are chunked) ----

function cachePut_(key, text) {
  var cache = CacheService.getScriptCache();
  var parts = Math.ceil(text.length / CHUNK);
  var obj = {};
  obj[key + ":n"] = String(parts);
  for (var i = 0; i < parts; i++) obj[key + ":" + i] = text.substr(i * CHUNK, CHUNK);
  cache.putAll(obj, CACHE_SECONDS);
}

function cacheGet_(key) {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get(key + ":n"));
  if (!n) return null;
  var keys = [];
  for (var i = 0; i < n; i++) keys.push(key + ":" + i);
  var got = cache.getAll(keys);
  var out = "";
  for (var j = 0; j < n; j++) {
    if (got[keys[j]] == null) return null;
    out += got[keys[j]];
  }
  return out;
}

// ---- LLM prices ----

function num_(v) { return typeof v === "number" && isFinite(v) ? v : null; }

function slimPrices_(doc) {
  return (doc.models || []).map(function (m) {
    return [m.provider, m.model, m.name || m.model, (m.aliases || []).join("|"), m.status || "listed",
      num_(m.input), num_(m.output), num_(m.cache_read), num_(m.batch_input), num_(m.batch_output), m.checked || doc.generated || ""];
  });
}

function prices_() {
  var cached = cacheGet_("prices");
  if (cached) return JSON.parse(cached);
  var res = UrlFetchApp.fetch(PRICES_URL, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error("Price table unavailable (HTTP " + res.getResponseCode() + ")");
  var rows = slimPrices_(JSON.parse(res.getContentText()));
  cachePut_("prices", JSON.stringify(rows));
  return rows;
}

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
 * @param {string|Array} model Model id or name, e.g. "gpt-5", "claude-opus-4-5", "gemini 2.5 flash". Accepts a range.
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

function parties_() {
  var cached = cacheGet_("urp");
  if (cached) return JSON.parse(cached);
  var res = UrlFetchApp.fetch(URP_URL, { muteHttpExceptions: true, followRedirects: true });
  if (res.getResponseCode() !== 200) throw new Error("Restricted-party list unavailable (HTTP " + res.getResponseCode() + ")");
  var index = {};
  res.getContentText().split(/\r?\n/).forEach(function (line) {
    if (!line.trim()) return;
    var r;
    try { r = JSON.parse(line); } catch (e) { return; }
    var primary = r.NAME_ORG || r.NAME_FULL;
    if (!primary) return;
    var label = (r.LIST_NAME || r.DATA_SOURCE) + (r.LISTED_ON ? " (listed " + r.LISTED_ON + ")" : "") + ": " + primary;
    var names = [primary].concat((r.NAMES || []).map(function (n) { return n.NAME_ORG || n.NAME_FULL; }));
    names.forEach(function (n) {
      var c = core_(n);
      if (!c) return;
      if (!index[c]) index[c] = [];
      if (index[c].indexOf(label) < 0) index[c].push(label);
    });
  });
  cachePut_("urp", JSON.stringify(index));
  return index;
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

// ---- AI bill audit (AI Spend) ----

function csvCell_(v) {
  var s = Object.prototype.toString.call(v) === "[object Date]" ? Utilities.formatDate(v, "UTC", "yyyy-MM-dd") : String(v == null ? "" : v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function audit_(values) {
  var rows = values.filter(function (r) { return r.some(function (c) { return c !== "" && c != null; }); });
  if (rows.length < 2) throw new Error("select a header row and at least one usage row (date, model, input_tokens, output_tokens, or a cloud billing export)");
  var csv = rows.map(function (r) { return r.map(csvCell_).join(","); }).join("\n");
  var res = UrlFetchApp.fetch(AUDIT_URL, { method: "post", contentType: "text/csv", payload: csv, muteHttpExceptions: true });
  var j = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200) throw new Error(j.error || "audit failed");
  return j;
}

/**
 * Audits LLM usage or a cloud billing export in a range: monthly spend and the savings found.
 * Accepts OpenAI or Anthropic usage, an AWS CUR, a Google Cloud billing export, an Azure cost
 * export, OpenRouter activity, or columns date, model, input_tokens, output_tokens.
 * @param {A1:F1000} range The usage rows, header row first.
 * @return A two-column summary.
 * @customfunction
 */
function LLMAUDIT(range) {
  var j = audit_(range);
  return [
    ["Monthly spend (USD)", j.monthly_usd],
    ["Savings found per month (USD)", j.savings_found_monthly_usd],
    ["Savings per year (USD)", j.savings_found_yearly_usd],
    ["Recommendations", j.recommendations],
    ["See the plan", j.unlock],
  ];
}

function auditBill_() {
  var ui = SpreadsheetApp.getUi();
  try {
    var j = audit_(SpreadsheetApp.getActiveSheet().getDataRange().getValues());
    var fmt = function (x) { return "$" + Number(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var html = '<div style="font:14px sans-serif"><p>' + j.period.first_day + " to " + j.period.last_day + " (" + j.period.days + " days). Spend at that pace: <b>" + fmt(j.monthly_usd) + "/month</b>.</p>" +
      '<p style="font-size:22px;color:#1e8e3e;font-weight:bold">' + fmt(j.savings_found_monthly_usd) + "/month in savings found</p><p>" + fmt(j.savings_found_yearly_usd) + " a year across " + j.recommendations + " recommendations.</p>" +
      '<p><a href="' + j.unlock + '" target="_blank">See the plan and put it into effect</a></p></div>';
    ui.showModalDialog(HtmlService.createHtmlOutput(html).setWidth(420).setHeight(240), "AI bill audit");
  } catch (e) {
    ui.alert("AI bill audit", String(e.message || e), ui.ButtonSet.OK);
  }
}
