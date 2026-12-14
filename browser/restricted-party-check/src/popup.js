/* global UrpCore */
"use strict";
const ext = globalThis.chrome || globalThis.browser;
const CHANNEL = "EXT_CHANNEL";
const $ = (id) => document.getElementById(id);
let index = null;

function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k != null) e.appendChild(typeof k === "string" ? document.createTextNode(k) : k);
  return e;
}

function partyItem(p) {
  const li = el("li", null, el("strong", null, p.name), " · " + p.list + (p.listed_on ? " · listed " + p.listed_on : ""));
  if (p.source_url) {
    const a = el("a", null, " source");
    a.href = p.source_url;
    a.target = "_blank";
    a.rel = "noopener";
    li.appendChild(a);
  }
  return li;
}

function render() {
  const out = $("out");
  out.textContent = "";
  const q = $("q").value.trim();
  if (!index || q.length < 2) return;
  const r = UrpCore.check(index, q);
  if (r.exact.length) {
    const ul = el("ul");
    r.exact.forEach((p) => ul.appendChild(partyItem(p)));
    out.appendChild(el("div", "res hit", el("strong", null, "Listed: " + r.exact.length + " match" + (r.exact.length > 1 ? "es" : "")), ul));
  } else {
    out.appendChild(el("div", "res clear", "No exact match for \"" + q + "\" on the free lists."));
  }
  if (r.related.length) {
    const ul = el("ul");
    r.related.slice(0, 8).forEach((p) => ul.appendChild(partyItem(p)));
    out.appendChild(el("div", "res rel", "Similar listed names", ul));
  }
}

$("pro").href = UrpCore.premiumUrl(CHANNEL);
$("q").addEventListener("input", render);

$("scan").addEventListener("click", async () => {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  const box = $("scanout");
  box.textContent = "";
  if (!tab || !tab.id) return;
  try {
    await ext.scripting.insertCSS({ target: { tabId: tab.id }, files: ["content.css"] });
    const res = await ext.scripting.executeScript({ target: { tabId: tab.id }, files: ["urp-core.js", "content.js"] });
    const r = res && res[0] && res[0].result;
    if (!r || !r.parties.length) {
      box.appendChild(el("div", "res clear", "No listed names found on this page."));
      return;
    }
    const ul = el("ul");
    r.parties.slice(0, 12).forEach((p) => ul.appendChild(el("li", null, el("strong", null, p.seen), " · " + p.list)));
    box.appendChild(el("div", "res hit", el("strong", null, r.count + " highlighted on the page"), ul));
  } catch (e) {
    box.appendChild(el("div", "res rel", "This page cannot be scanned."));
  }
});

ext.runtime.sendMessage({ type: "rpc:list" }, async (doc) => {
  if (!doc || !doc.parties) return;
  index = UrpCore.buildIndex(doc.parties);
  $("asof").textContent = doc.parties.length + " listed parties · " + (doc.fetched || "");
  const { pendingQuery } = await ext.storage.local.get("pendingQuery");
  if (pendingQuery) {
    $("q").value = pendingQuery;
    await ext.storage.local.remove("pendingQuery");
  }
  render();
});
