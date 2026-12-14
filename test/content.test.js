// Runs the built content scripts in jsdom with a stubbed extension API.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { JSDOM } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
if (!fs.existsSync(path.join(DIST, "llm-price-lens-chrome", "manifest.json"))) {
  execFileSync("python", [path.join(ROOT, "scripts", "build_browser.py")], { stdio: "ignore" });
}

function load(dir, scripts, data, html) {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.chrome = {
    runtime: { sendMessage: (_m, cb) => setTimeout(() => cb(data), 0) },
    storage: { local: { get: async () => ({}), set: async () => {} } },
  };
  let last;
  for (const s of scripts) last = w.eval(fs.readFileSync(path.join(DIST, dir, s), "utf8"));
  return { w, result: last };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("LLM Price Lens underlines model names and shows a price card with the store channel", async () => {
  const data = JSON.parse(fs.readFileSync(path.join(DIST, "llm-price-lens-firefox", "data", "prices.json"), "utf8"));
  const { w } = load("llm-price-lens-firefox", ["prices-core.js", "content.js"], data,
    "<p>Pricing for claude-opus-4-5 and gpt-5-mini.</p><textarea>gpt-5</textarea>");
  await wait(30);
  const hits = [...w.document.querySelectorAll(".lpl-hit")].map((e) => e.textContent);
  assert.deepStrictEqual(hits, ["claude-opus-4-5", "gpt-5-mini"]);
  const span = w.document.querySelector(".lpl-hit");
  span.dispatchEvent(new w.MouseEvent("mouseover", { bubbles: true }));
  assert.ok(w.document.querySelector("[data-lpl-card]"), "card rendered");
  const src = fs.readFileSync(path.join(DIST, "llm-price-lens-firefox", "content.js"), "utf8");
  assert.ok(src.includes('"amo"') && !src.includes("EXT_CHANNEL"));
});

test("Restricted Party Check highlights listed names and returns them", async () => {
  const data = JSON.parse(fs.readFileSync(path.join(DIST, "restricted-party-check-edge", "data", "parties.json"), "utf8"));
  const { result } = load("restricted-party-check-edge", ["urp-core.js", "content.js"], data,
    "<p>Suppliers: Hikvision, Acme Widgets LLC, ZTE Corporation.</p>");
  const r = await result;
  assert.ok(r.count >= 2);
  const seen = r.parties.map((p) => p.seen);
  assert.ok(seen.includes("Hikvision") && seen.includes("ZTE"));
  assert.ok(!seen.some((s) => /acme/i.test(s)));
});

test("store builds differ only in channel and background type", () => {
  const ff = JSON.parse(fs.readFileSync(path.join(DIST, "restricted-party-check-firefox", "manifest.json"), "utf8"));
  const ed = JSON.parse(fs.readFileSync(path.join(DIST, "restricted-party-check-edge", "manifest.json"), "utf8"));
  assert.ok(ff.background.scripts && ff.browser_specific_settings.gecko.id);
  assert.deepStrictEqual(ff.browser_specific_settings.gecko.data_collection_permissions, { required: ["none"] });
  assert.strictEqual(ed.background.service_worker, "background.js");
  assert.ok(ff.homepage_url.endsWith("channel=amo") && ed.homepage_url.endsWith("channel=edge-addons"));
});
