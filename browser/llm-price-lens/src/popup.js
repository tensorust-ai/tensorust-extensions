/* global PriceCore */
"use strict";
const ext = globalThis.chrome || globalThis.browser;
const CHANNEL = "EXT_CHANNEL";
const $ = (id) => document.getElementById(id);
let table = null;

function td(text, cls) {
  const e = document.createElement("td");
  if (cls) e.className = cls;
  e.textContent = text;
  return e;
}

function render() {
  const tbody = $("res").querySelector("tbody");
  tbody.textContent = "";
  if (!table) return;
  const found = PriceCore.search(table, $("q").value, 30);
  $("empty").hidden = found.length > 0;
  $("res").hidden = found.length === 0;
  const tin = Math.max(0, Number($("tin").value) || 0);
  const tout = Math.max(0, Number($("tout").value) || 0);
  const calls = Math.max(1, Number($("calls").value) || 1);
  for (const m of found) {
    const tr = document.createElement("tr");
    const name = document.createElement("td");
    const a = document.createElement("a");
    a.href = PriceCore.upgradeUrl(CHANNEL, m);
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = m.name;
    name.appendChild(a);
    const sub = document.createElement("div");
    sub.className = "mut";
    sub.textContent = m.provider + (m.status === "retired" ? " · retired" : "");
    name.appendChild(sub);
    tr.appendChild(name);
    tr.appendChild(td(PriceCore.fmtUsd(m.input), "n"));
    tr.appendChild(td(PriceCore.fmtUsd(m.output), "n"));
    const c = PriceCore.cost(m, tin, tout);
    tr.appendChild(td(c == null ? "n/a" : PriceCore.fmtUsd(c * calls), "n"));
    tbody.appendChild(tr);
  }
}

$("pro").href = PriceCore.upgradeUrl(CHANNEL);
for (const id of ["q", "tin", "tout", "calls"]) $(id).addEventListener("input", render);

$("scan").addEventListener("click", async () => {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  try {
    await ext.scripting.insertCSS({ target: { tabId: tab.id }, files: ["content.css"] });
    await ext.scripting.executeScript({ target: { tabId: tab.id }, files: ["prices-core.js", "content.js"] });
    $("scan").textContent = "Done: hover the underlined names";
  } catch (e) {
    $("scan").textContent = "This page cannot be scanned";
  }
});

ext.runtime.sendMessage({ type: "lpl:table" }, (t) => {
  table = t;
  if (t) $("asof").textContent = t.models.length + " models · table of " + (t.generated || "n/a");
  render();
});
