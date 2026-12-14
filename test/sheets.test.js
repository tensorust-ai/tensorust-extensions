// Runs the Apps Script code in a VM with UrlFetchApp and CacheService backed by the local snapshots.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
function load() {
  const store = new Map();
  let fetches = 0;
  const ctx = {
    UrlFetchApp: {
      fetch(url) {
        fetches++;
        const file = url.includes("prices.json") ? "core/prices.snapshot.json" : "core/urp.snapshot.jsonl";
        const text = fs.readFileSync(path.join(ROOT, file), "utf8");
        return { getResponseCode: () => 200, getContentText: () => text };
      },
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (store.has(k) ? store.get(k) : null),
        getAll: (ks) => Object.fromEntries(ks.filter((k) => store.has(k)).map((k) => [k, store.get(k)])),
        putAll: (o) => { for (const [k, v] of Object.entries(o)) { assert.ok(v.length <= 100000, "cache value over 100 KB"); store.set(k, v); } },
      }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "sheets", "Code.gs"), "utf8"), ctx);
  return { ctx, fetches: () => fetches };
}

test("LLMPRICE and LLMCOST", () => {
  const { ctx, fetches } = load();
  assert.strictEqual(typeof ctx.LLMPRICE("claude-opus-4-5"), "number");
  assert.strictEqual(ctx.LLMPRICE("claude-opus-4-5", "provider"), "anthropic");
  assert.strictEqual(ctx.LLMPRICE("no-such-model"), "not found");
  assert.deepStrictEqual(ctx.LLMPRICE([["claude-opus-4-5"], [""]], "provider"), [["anthropic"], [""]]);
  const inP = ctx.LLMPRICE("claude-opus-4-5", "input"), outP = ctx.LLMPRICE("claude-opus-4-5", "output");
  assert.ok(Math.abs(ctx.LLMCOST("claude-opus-4-5", 1e6, 1e6, 2) - 2 * (inP + outP)) < 1e-9);
  assert.throws(() => ctx.LLMPRICE("gpt-5", "bogus"));
  assert.strictEqual(fetches(), 1, "the table is fetched once, then served from cache");
});

test("LLMCHEAPEST returns a header and sorted rows", () => {
  const { ctx } = load();
  const t = ctx.LLMCHEAPEST(10000, 1000, 5);
  assert.strictEqual(t.length, 6);
  for (let i = 2; i < t.length; i++) assert.ok(t[i][4] >= t[i - 1][4]);
});

test("RPCHECK", () => {
  const { ctx } = load();
  assert.match(ctx.RPCHECK("Huawei Technologies Co., Ltd."), /^LISTED: /);
  assert.match(ctx.RPCHECK("ZTE Corporation"), /^LISTED: /);
  assert.strictEqual(ctx.RPCHECK("Acme Widgets LLC"), "No match on free lists");
  assert.strictEqual(ctx.RPCHECK([["Hikvision"], ["Acme"]])[1][0], "No match on free lists");
});

test("dated ids resolve", () => {
  const { ctx } = load();
  assert.strictEqual(ctx.LLMPRICE("claude-sonnet-4-5", "provider"), "anthropic");
});

test("LLMAUDIT posts the range as CSV to the AI Spend audit and returns a summary", () => {
  let sent = null;
  const ctx = {
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
    UrlFetchApp: {
      fetch(url, opts) {
        sent = { url, opts };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ period: { first_day: "2026-12-01", last_day: "2026-12-02", days: 2 }, monthly_usd: 1000, savings_found_monthly_usd: 400, savings_found_yearly_usd: 4800, recommendations: 2, unlock: "https://spend.tensorust.com/checkout?plan=team&channel=sheets" }) };
      },
    },
    CacheService: { getScriptCache: () => ({ get: () => null, getAll: () => ({}), putAll: () => {} }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "sheets", "Code.gs"), "utf8"), ctx);
  const out = ctx.LLMAUDIT([["date", "model", "input_tokens", "output_tokens"], [new Date("2026-12-01T00:00:00Z"), "gpt-4o", 1000000, 100000], ["", "", "", ""]]);
  assert.strictEqual(sent.url, "https://spend.tensorust.com/audit?channel=sheets");
  assert.strictEqual(sent.opts.payload, "date,model,input_tokens,output_tokens\n2026-12-01,gpt-4o,1000000,100000");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(out[1])), ["Savings found per month (USD)", 400]);
  assert.throws(() => ctx.LLMAUDIT([["date"]]), /header row/);
});
