const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../core/prices-core.js");

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "core", "prices.snapshot.json"), "utf8"));
const doc = P.slim(raw);
const index = P.buildIndex(doc);

test("snapshot is a valid table", () => {
  assert.ok(P.isValidTable(raw));
  assert.ok(!P.isValidTable({ models: [] }));
  assert.ok(!P.isValidTable(null));
});

test("lookup by id, alias, vendor-prefixed id and display name", () => {
  const byId = P.lookup(index, "claude-opus-4-5");
  assert.ok(byId.length >= 1);
  assert.strictEqual(byId[0].provider, "anthropic", "first-party entry ranks first");
  assert.ok(P.lookup(index, "CLAUDE-OPUS-4-5-20251101").some((m) => m.model === "claude-opus-4-5"));
  assert.ok(P.lookup(index, "mistral-large-latest").some((m) => m.model === "mistral-large-4"));
  assert.ok(P.lookup(index, "Mistral Large 4").length >= 1);
  assert.strictEqual(P.lookup(index, "not-a-model").length, 0);
});

test("cost uses per-1M prices, cache reads and batch", () => {
  const m = { input: 3, output: 15, cache_read: 0.3, batch_input: 1.5, batch_output: 7.5 };
  assert.strictEqual(P.cost(m, 1e6, 0), 3);
  assert.strictEqual(P.cost(m, 0, 1e6), 15);
  assert.strictEqual(P.cost(m, 1e6, 0, { cachedTokens: 1e6 }), 0.3);
  assert.strictEqual(P.cost(m, 1e6, 1e6, { batch: true }), 9);
  assert.strictEqual(P.cost({ input: null, output: 1 }, 1, 1), null);
});

test("price formatting", () => {
  assert.strictEqual(P.fmtUsd(3), "$3");
  assert.strictEqual(P.fmtUsd(0.25), "$0.25");
  assert.strictEqual(P.fmtUsd(0.0042), "$0.0042");
  assert.strictEqual(P.fmtUsd(1500), "$1,500");
  assert.strictEqual(P.fmtPer1M(null), "n/a");
});

test("text scan finds model ids on token boundaries only", () => {
  const re = P.keyRegex(index, 4);
  const text = "We moved from gpt-5 to gpt-5-mini and claude-opus-4-5; mygpt-5x is not a model.";
  const hits = P.findAll(re, text);
  const keys = hits.map((h) => h.key.toLowerCase());
  const inside = text.indexOf("mygpt-5x");
  assert.ok(!hits.some((h) => h.start > inside && h.start < inside + 8), "nothing matched inside mygpt-5x");
  assert.ok(keys.includes("gpt-5"));
  assert.ok(keys.includes("gpt-5-mini"));
  assert.ok(keys.includes("claude-opus-4-5"));
});

test("search ranks exact matches first", () => {
  const r = P.search(doc, "claude-opus-4-5", 5);
  assert.strictEqual(r[0].model, "claude-opus-4-5");
  assert.ok(P.search(doc, "gemini flash", 50).every((m) => /gemini/i.test(m.model + m.name) && /flash/i.test(m.model + m.name)));
  assert.deepStrictEqual(P.search(doc, "   ", 5), []);
});

test("upgrade links carry the channel and never a key", () => {
  const m = P.lookup(index, "claude-opus-4-5")[0];
  assert.strictEqual(P.upgradeUrl("amo"), "https://prices.tensorust.com/?channel=amo");
  assert.strictEqual(P.upgradeUrl("openvsx", m), "https://prices.tensorust.com/models/anthropic/claude-opus-4-5?channel=openvsx");
});

test("dated snapshot ids are found by their undated name", () => {
  assert.ok(P.lookup(index, "claude-sonnet-4-5").some((m) => m.model === "claude-sonnet-4-5-20250929"));
});
