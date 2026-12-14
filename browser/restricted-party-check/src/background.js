// Keeps the free US Restricted Parties list cached for a day; the bundled snapshot is the offline fallback.
/* global UrpCore, importScripts */
if (typeof UrpCore === "undefined" && typeof importScripts === "function") importScripts("urp-core.js");
const ext = globalThis.chrome || globalThis.browser;
const DAY = 24 * 3600 * 1000;

async function bundled() {
  const r = await fetch(ext.runtime.getURL("data/parties.json"));
  return r.json();
}

async function refresh(force) {
  const { parties, fetchedAt } = await ext.storage.local.get(["parties", "fetchedAt"]);
  if (!force && parties && fetchedAt && Date.now() - fetchedAt < DAY) return parties;
  try {
    const r = await fetch(UrpCore.LIST_URL, { cache: "no-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const list = UrpCore.slim(UrpCore.parseJsonl(await r.text()));
    if (!UrpCore.isValidList(list)) throw new Error("unexpected list shape");
    const doc = { fetched: new Date().toISOString().slice(0, 10), parties: list };
    await ext.storage.local.set({ parties: doc, fetchedAt: Date.now() });
    return doc;
  } catch (e) {
    return parties || bundled();
  }
}

async function scanTab(tabId) {
  await ext.scripting.insertCSS({ target: { tabId }, files: ["content.css"] });
  const res = await ext.scripting.executeScript({ target: { tabId }, files: ["urp-core.js", "content.js"] });
  return res && res[0] ? res[0].result : null;
}

ext.runtime.onInstalled.addListener(() => {
  refresh(true);
  ext.contextMenus.create({ id: "rpc-check", title: "Check \"%s\" against US restricted-party lists", contexts: ["selection"] });
  ext.contextMenus.create({ id: "rpc-scan", title: "Flag restricted parties on this page", contexts: ["page"] });
});

ext.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "rpc-scan" && tab && tab.id) scanTab(tab.id).catch(() => {});
  if (info.menuItemId === "rpc-check" && info.selectionText) {
    ext.storage.local.set({ pendingQuery: info.selectionText.slice(0, 200) }).then(() => {
      if (ext.action && ext.action.openPopup) ext.action.openPopup().catch(() => {});
    });
  }
});

ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "rpc:list") {
    refresh(false).then(sendResponse, () => bundled().then(sendResponse));
    return true;
  }
  return false;
});
