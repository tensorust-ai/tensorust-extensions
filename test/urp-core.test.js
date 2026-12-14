const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const U = require("../core/urp-core.js");

const parties = U.slim(U.parseJsonl(fs.readFileSync(path.join(__dirname, "..", "core", "urp.snapshot.jsonl"), "utf8")));
const index = U.buildIndex(parties);
const res = U.pageRegexes(index);

test("snapshot parses into a valid list", () => {
  assert.ok(U.isValidList(parties));
  assert.ok(!U.isValidList([]));
  assert.deepStrictEqual(U.parseJsonl('{"a":1}\nnot json\n\n{"b":2}'), [{ a: 1 }, { b: 2 }]);
});

test("core strips legal-form suffixes and punctuation", () => {
  assert.strictEqual(U.core("Huawei Technologies Co., Ltd."), "huawei");
  assert.strictEqual(U.core("The Acme Holdings, Inc."), "acme");
  assert.strictEqual(U.core("Zhejiang Dahua Technology Co."), "zhejiang dahua");
});

test("exact check finds listed companies whatever the legal suffix", () => {
  for (const q of ["Huawei Technologies Co., Ltd.", "huawei technologies company", "ZTE Corporation", "zte", "Hikvision"]) {
    assert.ok(U.check(index, q).exact.length >= 1, q);
  }
  assert.strictEqual(U.check(index, "Acme Widgets LLC").exact.length, 0);
});

test("page scan flags names and acronyms but not ordinary words", () => {
  const text = "Our cameras come from Hikvision and ZTE; the camel crossed. A zte typo. DJI drones.";
  const found = U.scanText(index, res, text).map((h) => h.text);
  assert.ok(found.includes("Hikvision"));
  assert.ok(found.includes("ZTE"));
  assert.ok(found.includes("DJI"));
  assert.ok(!found.includes("camel"), "lower-case single words are not names");
  assert.ok(!found.includes("zte"), "acronyms match only as written");
});

test("hits do not overlap and carry offsets into the text", () => {
  const text = "Huawei Technologies Co., Ltd. and Hikvision";
  const hits = U.scanText(index, res, text);
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i].start >= hits[i - 1].end);
  for (const h of hits) assert.strictEqual(text.slice(h.start, h.end), h.text);
});

test("premium link carries the channel", () => {
  assert.strictEqual(U.premiumUrl("amo"), "https://feed.tensorust.com/?channel=amo");
});
