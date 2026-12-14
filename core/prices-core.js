// LLM price lookup shared by the browser and editor extensions.
// Works as a plain browser script (sets globalThis.PriceCore) and as a CommonJS module.
(function (root) {
  "use strict";

  const PRICES_URL = "https://raw.githubusercontent.com/Mattbusel/llm-prices/main/prices.json";
  const PRO_URL = "https://prices.tensorust.com/";
  const FIRST_PARTY = ["anthropic", "openai", "google", "deepseek", "mistral", "xai", "cohere", "perplexity"];

  function norm(s) {
    return String(s || "").trim().toLowerCase();
  }

  // Keep only the fields the extensions show; drops notes and anything not needed.
  function slim(doc) {
    return {
      generated: doc.generated,
      models: (doc.models || []).map((m) => ({
        provider: m.provider,
        model: m.model,
        name: m.name || m.model,
        aliases: Array.isArray(m.aliases) ? m.aliases : [],
        status: m.status || "listed",
        input: num(m.input),
        output: num(m.output),
        cache_read: num(m.cache_read),
        cache_write: m.cache_write && typeof m.cache_write === "object" ? num(m.cache_write["5m"] ?? Object.values(m.cache_write)[0]) : num(m.cache_write),
        batch_input: num(m.batch_input),
        batch_output: num(m.batch_output),
        source_url: m.source_url || null,
        checked: m.checked || doc.generated || null,
      })),
    };
  }

  function num(v) {
    return typeof v === "number" && isFinite(v) ? v : null;
  }

  // Validate a downloaded table before trusting it over the bundled snapshot.
  function isValidTable(doc) {
    return !!doc && Array.isArray(doc.models) && doc.models.length >= 50 &&
      doc.models.every((m) => typeof m.provider === "string" && typeof m.model === "string");
  }

  // Index every model by id, alias, the id after a "vendor/" prefix, and (first-party only) display name.
  function buildIndex(doc) {
    const byKey = new Map();
    const add = (key, m) => {
      const k = norm(key);
      if (!k || k.length < 3) return;
      let list = byKey.get(k);
      if (!list) byKey.set(k, (list = []));
      if (!list.includes(m)) list.push(m);
    };
    for (const m of doc.models) {
      add(m.model, m);
      for (const a of m.aliases) add(a, m);
      for (const id of [m.model, ...m.aliases]) if (/-\d{8}$/.test(id)) add(id.replace(/-\d{8}$/, ""), m); // dated snapshot ids
      for (const id of [m.model, ...m.aliases]) {
        const slash = id.lastIndexOf("/");
        if (slash > 0) add(id.slice(slash + 1), m);
        const dot = id.match(/^(?:[a-z]{2}\.)?[a-z0-9-]+\.(.+)$/i); // bedrock "us.anthropic.claude-..." -> "claude-..."
        if (m.provider === "bedrock" && dot) add(dot[1].replace(/-v\d+(:\d+)?$/i, ""), m);
      }
      if (FIRST_PARTY.includes(m.provider) && m.name && /\d/.test(m.name)) add(m.name, m);
    }
    for (const list of byKey.values()) list.sort(rank);
    return byKey;
  }

  function rank(a, b) {
    const fa = FIRST_PARTY.includes(a.provider) ? 0 : 1;
    const fb = FIRST_PARTY.includes(b.provider) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    if ((a.status === "retired") !== (b.status === "retired")) return a.status === "retired" ? 1 : -1;
    return blended(a) - blended(b);
  }

  // A simple 3:1 input:output blend, used only to order alternatives.
  function blended(m) {
    if (m.input == null || m.output == null) return Infinity;
    return (3 * m.input + m.output) / 4;
  }

  function lookup(index, text) {
    return index.get(norm(text)) || [];
  }

  // Cost in USD for a call, prices are USD per 1M tokens.
  function cost(m, inputTokens, outputTokens, opts) {
    const o = opts || {};
    const cached = Math.max(0, Math.min(o.cachedTokens || 0, inputTokens));
    const batch = !!o.batch && m.batch_input != null && m.batch_output != null;
    const inP = batch ? m.batch_input : m.input;
    const outP = batch ? m.batch_output : m.output;
    if (inP == null || outP == null) return null;
    const cacheP = m.cache_read != null ? m.cache_read : inP;
    return ((inputTokens - cached) * inP + cached * cacheP + outputTokens * outP) / 1e6;
  }

  function fmtUsd(v) {
    if (v == null) return "n/a";
    if (v === 0) return "$0";
    if (v < 0.01) return "$" + v.toPrecision(2);
    if (v < 100) return "$" + v.toFixed(v < 1 ? 3 : 2).replace(/0+$/, "").replace(/\.$/, "");
    return "$" + Math.round(v).toLocaleString("en-US");
  }

  function fmtPer1M(v) {
    return v == null ? "n/a" : fmtUsd(v) + "/1M";
  }

  // Cheapest entry for the same underlying model across providers (matched by the id after any vendor prefix).
  function alternatives(index, m) {
    const base = norm(m.model.slice(m.model.lastIndexOf("/") + 1));
    return lookup(index, base).filter((x) => x !== m && x.status !== "retired" && x.input != null);
  }

  // Search by substring over id, alias and name. Returns at most `limit` models.
  function search(doc, q, limit) {
    const t = norm(q).replace(/\s+/g, " ");
    if (!t) return [];
    const words = t.split(" ");
    const out = [];
    for (const m of doc.models) {
      const hay = norm([m.provider, m.model, m.name, ...m.aliases].join(" "));
      if (words.every((w) => hay.includes(w))) out.push(m);
    }
    out.sort((a, b) => {
      const ea = norm(a.model) === t || norm(a.name) === t ? 0 : 1;
      const eb = norm(b.model) === t || norm(b.name) === t ? 0 : 1;
      return ea - eb || rank(a, b);
    });
    return out.slice(0, limit || 25);
  }

  // Build one case-insensitive regex that finds any indexed key in running text.
  // Keys are matched on token boundaries so "gpt-5" does not match inside "gpt-5-mini".
  function keyRegex(index, minLen) {
    const keys = [...index.keys()].filter((k) => k.length >= (minLen || 4)).sort((a, b) => b.length - a.length);
    if (!keys.length) return null;
    const esc = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"));
    return new RegExp("(^|[^A-Za-z0-9_.:/-])(" + esc.join("|") + ")(?![A-Za-z0-9_:/-]|\\.[A-Za-z0-9])", "gi");
  }

  function findAll(re, text) {
    const hits = [];
    if (!re) return hits;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const start = m.index + m[1].length;
      hits.push({ start, end: start + m[2].length, key: m[2] });
      if (re.lastIndex === m.index) re.lastIndex++;
    }
    return hits;
  }

  function upgradeUrl(channel, model) {
    const base = model
      ? PRO_URL + "models/" + encodeURIComponent(model.provider) + "/" + model.model.split("/").map(encodeURIComponent).join("/")
      : PRO_URL;
    return base + "?channel=" + encodeURIComponent(channel);
  }

  const api = { PRICES_URL, PRO_URL, FIRST_PARTY, slim, isValidTable, buildIndex, lookup, cost, fmtUsd, fmtPer1M, alternatives, search, keyRegex, findAll, upgradeUrl, blended };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PriceCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
