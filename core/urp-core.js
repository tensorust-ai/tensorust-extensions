// Name matching against the free US Restricted Parties list (CC BY 4.0).
// Works as a plain browser script (sets globalThis.UrpCore) and as a CommonJS module.
(function (root) {
  "use strict";

  const LIST_URL = "https://github.com/Mattbusel/us-restricted-parties/releases/latest/download/all.jsonl";
  const PREMIUM_URL = "https://feed.tensorust.com/";

  // Legal-form words that do not identify a company; dropped before matching.
  const SUFFIXES = new Set([
    "co", "company", "corp", "corporation", "inc", "incorporated", "ltd", "limited", "llc", "plc",
    "group", "holding", "holdings", "sa", "ag", "gmbh", "bv", "nv", "pte", "pty", "kk", "the",
    "technology", "technologies", "tech",
  ]);

  function fold(s) {
    return String(s || "")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9一-鿿]+/g, " ")
      .trim();
  }

  // The identifying core of a name: folded words without legal-form suffixes.
  function core(s) {
    const words = fold(s).split(" ").filter(Boolean);
    while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words.pop();
    while (words.length > 1 && words[0] === "the") words.shift();
    return words.join(" ");
  }

  function parseJsonl(text) {
    const out = [];
    for (const line of String(text).split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try {
        out.push(JSON.parse(t));
      } catch (_) {
        /* skip a bad line */
      }
    }
    return out;
  }

  // Keep the fields the extension shows for each listed party.
  function slim(records) {
    return records
      .filter((r) => r && (r.NAME_ORG || r.NAME_FULL || (r.NAMES && r.NAMES.length)))
      .map((r) => {
        const names = new Set();
        const primary = r.NAME_ORG || r.NAME_FULL || r.NAMES[0].NAME_ORG || r.NAMES[0].NAME_FULL;
        names.add(primary);
        for (const n of r.NAMES || []) {
          const v = n.NAME_ORG || n.NAME_FULL;
          if (v) names.add(v);
        }
        return {
          id: r.RECORD_ID,
          name: primary,
          names: [...names],
          list: r.LIST_NAME || r.DATA_SOURCE,
          source: r.DATA_SOURCE,
          listed_on: r.LISTED_ON || null,
          source_url: r.SOURCE_URL || null,
          parent: r.PARENT_NAME || null,
        };
      });
  }

  function isValidList(records) {
    return Array.isArray(records) && records.length >= 100 && records.every((r) => r.name && r.list);
  }

  // Index: core name -> parties. Very short cores (<4 chars, e.g. "ZTE") are kept but only matched
  // case-sensitively as written in the list, to avoid flagging ordinary words.
  function buildIndex(parties) {
    const byCore = new Map();
    const acronyms = new Map();
    for (const p of parties) {
      for (const n of p.names) {
        const c = core(n);
        if (!c) continue;
        if (c.length < 4) {
          const up = c.replace(/ /g, "").toUpperCase();
          if (up.length >= 2 && new RegExp("(^|[^A-Za-z0-9])" + up + "(?![A-Za-z0-9])").test(n)) push(acronyms, up, p);
          continue;
        }
        push(byCore, c, p);
      }
    }
    return { byCore, acronyms };
  }

  function push(map, k, v) {
    let l = map.get(k);
    if (!l) map.set(k, (l = []));
    if (!l.includes(v)) l.push(v);
  }

  // Exact match on the identifying core of a name, then a prefix match ("Huawei" finds "Huawei Technologies").
  function check(index, query) {
    const q = core(query);
    if (!q) return { exact: [], related: [] };
    const exact = new Set(index.byCore.get(q) || []);
    for (const k of [q.replace(/ /g, "").toUpperCase(), String(query).trim().replace(/[^A-Za-z0-9]/g, "").toUpperCase()]) {
      for (const p of index.acronyms.get(k) || []) exact.add(p);
    }
    const related = new Set();
    if (q.length >= 4) {
      for (const [k, ps] of index.byCore) {
        if (k === q) continue;
        if (k.startsWith(q + " ") || q.startsWith(k + " ") || (" " + k + " ").includes(" " + q + " ")) {
          for (const p of ps) if (!exact.has(p)) related.add(p);
        }
      }
    }
    return { exact: [...exact], related: [...related].slice(0, 20) };
  }

  // One regex over running text for page scans. Word cores are matched with flexible whitespace
  // and punctuation; acronyms are matched case-sensitively in a separate regex.
  function pageRegexes(index) {
    const cores = [...index.byCore.keys()].sort((a, b) => b.length - a.length);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const words = cores.map((c) => c.split(" ").map(esc).join("[\\s,.&'()-]+"));
    const wordRe = words.length ? new RegExp("(^|[^\\p{L}\\p{N}])(" + words.join("|") + ")(?![\\p{L}\\p{N}])", "giu") : null;
    const acr = [...index.acronyms.keys()].sort((a, b) => b.length - a.length).map(esc);
    const acrRe = acr.length ? new RegExp("(^|[^A-Za-z0-9])(" + acr.join("|") + ")(?![A-Za-z0-9])", "g") : null;
    return { wordRe, acrRe };
  }

  function scanText(index, res, text) {
    const hits = [];
    for (const [re, isAcr] of [[res.wordRe, false], [res.acrRe, true]]) {
      if (!re) continue;
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        const start = m.index + m[1].length;
        const matched = m[2];
        const parties = isAcr ? index.acronyms.get(matched) || [] : index.byCore.get(core(matched)) || [];
        // Single-word names (e.g. "Camel") only count when written as a name: capitalised in the page.
        const singleWord = !isAcr && !/[\s,.&'()-]/.test(matched);
        if (singleWord && matched[0] === matched[0].toLowerCase() && matched[0] !== matched[0].toUpperCase()) {
          if (re.lastIndex === m.index) re.lastIndex++;
          continue;
        }
        if (parties.length) hits.push({ start, end: start + matched.length, text: matched, parties });
        if (re.lastIndex === m.index) re.lastIndex++;
      }
    }
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    const out = [];
    let last = -1;
    for (const h of hits) if (h.start >= last) { out.push(h); last = h.end; }
    return out;
  }

  function premiumUrl(channel) {
    return PREMIUM_URL + "?channel=" + encodeURIComponent(channel);
  }

  const api = { LIST_URL, PREMIUM_URL, fold, core, parseJsonl, slim, isValidList, buildIndex, check, pageRegexes, scanText, premiumUrl };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.UrpCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
