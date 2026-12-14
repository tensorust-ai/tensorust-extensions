// Keeps the public LLM price table cached for a day; the bundled snapshot is the offline fallback.
/* global PriceCore, importScripts */
if (typeof PriceCore === "undefined" && typeof importScripts === "function") importScripts("prices-core.js");
const ext = globalThis.chrome || globalThis.browser;
const DAY = 24 * 3600 * 1000;

async function bundled() {
  const r = await fetch(ext.runtime.getURL("data/prices.json"));
  return r.json();
}

async function refresh(force) {
  const { table, fetchedAt } = await ext.storage.local.get(["table", "fetchedAt"]);
  if (!force && table && fetchedAt && Date.now() - fetchedAt < DAY) return table;
  try {
    const r = await fetch(PriceCore.PRICES_URL, { cache: "no-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const doc = await r.json();
    if (!PriceCore.isValidTable(doc)) throw new Error("unexpected table shape");
    const slim = PriceCore.slim(doc);
    await ext.storage.local.set({ table: slim, fetchedAt: Date.now() });
    return slim;
  } catch (e) {
    return table || bundled();
  }
}

ext.runtime.onInstalled.addListener(() => { refresh(true); });
ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "lpl:table") {
    refresh(false).then(sendResponse, () => bundled().then(sendResponse));
    return true;
  }
  return false;
});
