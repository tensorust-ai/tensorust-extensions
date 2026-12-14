// Highlights names on the free US restricted-party lists in the page and returns what it found.
/* global UrpCore */
(function () {
  "use strict";
  const ext = globalThis.chrome || globalThis.browser;
  const CHANNEL = "EXT_CHANNEL";
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION", "SVG", "CANVAS", "IFRAME"]);

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.appendChild(typeof k === "string" ? document.createTextNode(k) : k);
    return e;
  }

  const CSS = `
    :host{all:initial}
    .c{font:13px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d2330;background:#fff;border:1px solid #e3c9a8;border-left:4px solid #e8590c;border-radius:8px;padding:10px 12px;width:320px;box-shadow:0 8px 24px rgba(0,0,0,.18)}
    .t{font-weight:700;margin-bottom:4px}.l{margin:4px 0;padding:4px 0;border-top:1px solid #f1e6d8}.l:first-of-type{border-top:0}
    .m{color:#5b6478;font-size:12px}a{color:#0b63c5}
    .pro{display:block;margin-top:8px;padding:7px 9px;border-radius:6px;background:#1d2330;color:#fff;text-decoration:none;font-size:12px;font-weight:600}`;

  let card = null;
  let hideTimer = null;
  const byId = new Map();

  function show(span) {
    const parties = (span.dataset.rpcIds || "").split("|").map((id) => byId.get(id)).filter(Boolean);
    if (!parties.length) return;
    hide(true);
    const body = el("div", { class: "c" }, el("div", { class: "t" }, "On a US restricted-party list"));
    for (const p of parties.slice(0, 4)) {
      const box = el("div", { class: "l" }, el("div", null, p.name), el("div", { class: "m" }, p.list + (p.listed_on ? " · listed " + p.listed_on : "")));
      if (p.source_url) box.appendChild(el("a", { href: p.source_url, target: "_blank", rel: "noopener" }, "Source notice"));
      body.appendChild(box);
    }
    body.appendChild(el("a", { class: "pro", href: UrpCore.premiumUrl(CHANNEL), target: "_blank", rel: "noopener" },
      "Subsidiaries and companies owned by listed parties are not on these lists. Screen them with the premium feed"));
    const host = el("div", { "data-rpc-card": "1" });
    host.style.cssText = "position:absolute;z-index:2147483647;";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.appendChild(el("style", null, CSS));
    shadow.appendChild(body);
    const r = span.getBoundingClientRect();
    host.style.left = Math.max(4, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - 336)) + "px";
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

  function scan(doc) {
    const index = UrpCore.buildIndex(doc.parties);
    const res = UrpCore.pageRegexes(index);
    for (const p of doc.parties) byId.set(p.id, p);
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || SKIP.has(p.tagName) || p.isContentEditable || p.closest(".rpc-hit,[data-rpc-card]")) return NodeFilter.FILTER_REJECT;
        return n.nodeValue && n.nodeValue.trim().length >= 2 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes = [];
    while (tw.nextNode()) nodes.push(tw.currentNode);
    const found = new Map();
    for (const node of nodes) {
      const hits = UrpCore.scanText(index, res, node.nodeValue);
      if (!hits.length) continue;
      const frag = document.createDocumentFragment();
      let pos = 0;
      for (const h of hits) {
        frag.appendChild(document.createTextNode(node.nodeValue.slice(pos, h.start)));
        const span = el("span", { class: "rpc-hit" }, node.nodeValue.slice(h.start, h.end));
        span.dataset.rpcIds = h.parties.map((p) => p.id).join("|");
        frag.appendChild(span);
        pos = h.end;
        for (const p of h.parties) found.set(p.id, { name: p.name, list: p.list, seen: h.text });
      }
      frag.appendChild(document.createTextNode(node.nodeValue.slice(pos)));
      node.parentNode.replaceChild(frag, node);
    }
    if (!window.__rpcListeners) {
      window.__rpcListeners = true;
      document.addEventListener("mouseover", (e) => { if (e.target.classList && e.target.classList.contains("rpc-hit")) show(e.target); });
      document.addEventListener("mouseout", (e) => { if (e.target.classList && e.target.classList.contains("rpc-hit")) hide(false); });
    }
    return { count: document.querySelectorAll(".rpc-hit").length, parties: [...found.values()] };
  }

  return new Promise((resolve) => {
    ext.runtime.sendMessage({ type: "rpc:list" }, (doc) => resolve(doc && doc.parties ? scan(doc) : { count: 0, parties: [] }));
  });
})();
