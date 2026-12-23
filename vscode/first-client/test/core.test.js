"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
const c = require("../core.js");

const card = { id: "a1", teaser: "Barbershop in Yonkers, NY", industry: "barbers", score: { total: 82.6 }, primary: { id: "mobile", title: "Not built for phones" }, findings: [{ title: "Slow to load" }, { title: "Not built for phones" }], price: { low: 900, high: 1680, scope: "5-page site" }, reach: ["phone", "email", "facebook"], seats_left: 3 };

test("a card carries what the view shows and nothing else", () => {
  assert.deepEqual(c.slim(card), { id: "a1", title: "Barbershop in Yonkers, NY", colour: "#22408a", problems: ["Not built for phones", "Slow to load"], price: "$900 to $1,680", scope: "5-page site", reach: "phone, email or Facebook", left: 3, score: 83 });
});
test("links carry the search, the business and the channel", () => {
  const u = new URL(c.siteUrl("Dayton, OH", "barbers", "a1"));
  assert.equal(u.origin, c.SITE);
  assert.deepEqual(Object.fromEntries(u.searchParams), { loc: "Dayton, OH", industry: "barbers", go: "1", ch: "openvsx", pick: "a1" });
  assert.equal(JSON.parse(Buffer.from(new URL(c.cursorLink()).searchParams.get("config"), "base64")).url, c.MCP);
});
test("lines cut in the middle are put together", async () => {
  const bytes = Buffer.from('{"t":"area","label":"San José"}\n{"t":"hit"}\nnot json\n{"t":"done"}'), cut = bytes.indexOf(0xc3) + 1, got = [];
  for await (const e of c.events((async function* () { yield bytes.subarray(0, cut); yield bytes.subarray(cut, cut + 9); yield bytes.subarray(cut + 9); })())) got.push(e);
  assert.deepEqual(got, [{ t: "area", label: "San José" }, { t: "hit" }, { t: "done" }]);
});
test("the settings file keeps everything that was in it", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "fc-")); t.after(() => fs.rm(home, { recursive: true, force: true }));
  for (const [app, key] of [["Windsurf", "serverUrl"], ["Kiro", "url"], ["Antigravity", "serverUrl"]]) {
    const f = c.settingsFile(app, home); assert.equal(f.key, key);
    assert.equal(await c.addServer(f.file, f.key), "added");
    assert.deepEqual(JSON.parse(await fs.readFile(f.file, "utf8")), { mcpServers: { "first-client": { [key]: c.MCP } } });
    assert.equal(await c.addServer(f.file, f.key), "there");
  }
  const own = path.join(home, "own.json");
  await fs.writeFile(own, '\uFEFF{"theme":1,"mcpServers":{"other":{"command":"x"}}}');
  assert.equal(await c.addServer(own, "url"), "added");
  assert.deepEqual(JSON.parse(await fs.readFile(own, "utf8")), { theme: 1, mcpServers: { other: { command: "x" }, "first-client": { url: c.MCP } } });
  for (const bad of ["{ // mine\n}", "[]", '{"mcpServers":[]}']) { await fs.writeFile(own, bad); assert.equal(await c.addServer(own, "url"), "unreadable"); assert.equal(await fs.readFile(own, "utf8"), bad); }
  assert.equal(c.settingsFile("Trae", home), null);
});
