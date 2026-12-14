// Underlines LLM model names on the page and shows a price card on hover.
/* global PriceCore */
(function () {
  "use strict";
  if (window.__lplLoaded) {
    if (window.__lplRescan) window.__lplRescan();
    return;
  }
  window.__lplLoaded = true;

  const ext = globalThis.chrome || globalThis.browser;
  const CHANNEL = "EXT_CHANNEL";
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION", "SVG", "CANVAS", "IFRAME"]);
  const MAX_HITS = 2000;
  let index = null;
  let re = null;
  let hits = 0;
  let card = null;
  let hideTimer = null;

  function load() {
    return new Promise((resolve) => {
      ext.runtime.sendMessage({ type: "lpl:table" }, (table) => resolve(table));
    });
  }

  function walk(rootNode) {
    if (!re || hits >= MAX_HITS) return;
    const tw = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || SKIP.has(p.tagName) || p.isContentEditable || p.closest(".lpl-hit,[data-lpl-card]")) return NodeFilter.FILTER_REJECT;
        return n.nodeValue && n.nodeValue.length >= 4 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes = [];
    while (tw.nextNode()) nodes.push(tw.currentNode);
    for (const node of nodes) {
      if (hits >= MAX_HITS) break;
      const found = PriceCore.findAll(re, node.nodeValue);
      if (!found.length) continue;
      const frag = document.createDocumentFragment();
      let pos = 0;
      for (const h of found) {
        const models = PriceCore.lookup(index, h.key);
        if (!models.length) continue;
        frag.appendChild(document.createTextNode(node.nodeValue.slice(pos, h.start)));
        const span = document.createElement("span");
        span.className = "lpl-hit";
        span.dataset.lplKey = h.key;
        span.textContent = node.nodeValue.slice(h.start, h.end);
        frag.appendChild(span);
        pos = h.end;
        hits++;
      }
      if (pos === 0) continue;
      frag.appendChild(document.createTextNode(node.nodeValue.slice(pos)));
      node.parentNode.replaceChild(frag, node);
    }
  }

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.appendChild(typeof k === "string" ? document.createTextNode(k) : k);
    return e;
  }

  function row(label, value) {
    return el("tr", null, el("th", null, label), el("td", null, value));
  }

  function renderCard(models) {
    const m = models[0];
    const body = el("div", { class: "c" });
    const title = el("div", { class: "t" }, m.name + " ", el("span", { class: "p" }, m.provider));
    if (m.status === "retired") title.appendChild(el("span", { class: "r" }, "retired"));
    body.appendChild(title);
    const tbl = el("table", null,
      row("Input", PriceCore.fmtPer1M(m.input)),
      row("Output", PriceCore.fmtPer1M(m.output)));
    if (m.cache_read != null) tbl.appendChild(row("Cache read", PriceCore.fmtPer1M(m.cache_read)));
    if (m.cache_write != null) tbl.appendChild(row("Cache write", PriceCore.fmtPer1M(m.cache_write)));
    if (m.batch_input != null) tbl.appendChild(row("Batch", PriceCore.fmtPer1M(m.batch_input) + " in, " + PriceCore.fmtPer1M(m.batch_output) + " out"));
    const ex = PriceCore.cost(m, 10000, 1000);
    if (ex != null) tbl.appendChild(row("10k in + 1k out", PriceCore.fmtUsd(ex)));
    body.appendChild(tbl);

    const alts = [...models.slice(1), ...PriceCore.alternatives(index, m)]
      .filter((x, i, a) => x !== m && a.indexOf(x) === i && x.status !== "retired" && PriceCore.blended(x) < PriceCore.blended(m))
      .sort((a, b) => PriceCore.blended(a) - PriceCore.blended(b))
      .slice(0, 3);
    if (alts.length) {
      body.appendChild(el("div", { class: "h" }, "Cheaper elsewhere"));
      const ul = el("ul");
      for (const a of alts) ul.appendChild(el("li", null, a.provider + ": " + PriceCore.fmtPer1M(a.input) + " in, " + PriceCore.fmtPer1M(a.output) + " out"));
      body.appendChild(ul);
    }
    const meta = el("div", { class: "m" }, "Checked " + (m.checked || "n/a"));
    if (m.source_url) {
      meta.appendChild(document.createTextNode(" · "));
      meta.appendChild(el("a", { href: m.source_url, target: "_blank", rel: "noopener" }, "provider page"));
    }
    body.appendChild(meta);
    body.appendChild(el("a", { class: "pro", href: PriceCore.upgradeUrl(CHANNEL, m), target: "_blank", rel: "noopener" },
      "Hourly prices, full history and change alerts: LLM Prices Pro"));
    return body;
  }

  const CSS = `
    :host{all:initial}
    .c{font:13px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e8eaf0;background:#141821;border:1px solid #2b3242;border-radius:10px;padding:12px 14px;width:300px;box-shadow:0 8px 24px rgba(0,0,0,.35)}
    .t{font-weight:700;font-size:14px;margin-bottom:6px}.p{color:#9aa3b5;font-weight:400;font-size:12px}
    .r{margin-left:6px;background:#5a2a2a;color:#ffc9c9;border-radius:4px;padding:0 5px;font-size:11px;font-weight:600}
    table{border-collapse:collapse;width:100%}th{color:#9aa3b5;font-weight:500;text-align:left;padding:2px 8px 2px 0;white-space:nowrap}td{text-align:right;padding:2px 0}
    .h{margin-top:8px;color:#9aa3b5;font-size:12px}ul{margin:2px 0 0;padding-left:16px}
    .m{margin-top:8px;color:#9aa3b5;font-size:11px}a{color:#7cc4ff}
    .pro{display:block;margin-top:10px;padding:7px 10px;border-radius:7px;background:#7cc4ff;color:#04121f;font-weight:700;text-decoration:none;text-align:center;font-size:12px}`;

  function show(span) {
    const models = PriceCore.lookup(index, span.dataset.lplKey);
    if (!models.length) return;
    hide(true);
    const host = el("div", { "data-lpl-card": "1" });
    host.style.cssText = "position:absolute;z-index:2147483647;";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.appendChild(el("style", null, CSS));
    shadow.appendChild(renderCard(models));
    const r = span.getBoundingClientRect();
    host.style.left = Math.max(4, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - 312)) + "px";
    host.style.top = window.scrollY + r.bottom + 6 + "px";
    host.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    host.addEventListener("mouseleave", () => hide(false));
    document.body.appendChild(host);
    card = host;
  }

  function hide(now) {
    clearTimeout(hideTimer);
    const go = () => { if (card) { card.remove(); card = null; } };
    if (now) go(); else hideTimer = setTimeout(go, 250);
  }

  document.addEventListener("mouseover", (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains("lpl-hit")) show(t);
  });
  document.addEventListener("mouseout", (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains("lpl-hit")) hide(false);
  });

  let pending = null;
  const queued = new Set();
  const observer = new MutationObserver((muts) => {
    for (const mu of muts) for (const n of mu.addedNodes) if (n.nodeType === 1) queued.add(n);
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      const nodes = [...queued];
      queued.clear();
      for (const n of nodes) if (n.isConnected && !n.closest("[data-lpl-card],.lpl-hit")) walk(n);
    }, 400);
  });

  window.__lplRescan = () => walk(document.body);

  load().then((table) => {
    if (!table || !table.models) return;
    index = PriceCore.buildIndex(table);
    re = PriceCore.keyRegex(index, 4);
    walk(document.body);
    observer.observe(document.body, { childList: true, subtree: true });
  });
})();
