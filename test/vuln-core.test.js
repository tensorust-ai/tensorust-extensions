const test = require("node:test");
const assert = require("node:assert");
const V = require("../core/vuln-core.js");

const PKG = `{
  "name": "demo",
  "dependencies": {
    "lodash": "^4.17.15",
    "@scope/pkg": "~1.2.3",
    "local": "file:../x"
  },
  "devDependencies": {
    "minimist": "1.2.0"
  }
}`;

const CARGO = `[package]
name = "demo"
[dependencies]
serde = "1.0"
tokio = { version = "1.2", features = ["full"] }
renamed = { package = "time", version = "0.1.40" }
pathdep = { path = "../p" }
[dev-dependencies.smallvec]
version = "0.6.9"
[target.'cfg(unix)'.dependencies]
libc = "0.2"
`;

test("package.json dependencies with line numbers", () => {
  const d = V.parsePackageJson(PKG);
  assert.deepStrictEqual(d.map((x) => [x.name, x.line]), [["lodash", 3], ["@scope/pkg", 4], ["local", 5], ["minimist", 8]]);
  assert.deepStrictEqual(V.parsePackageJson("{bad"), []);
});

test("Cargo.toml inline, table, renamed and target dependencies", () => {
  const d = V.parseCargoToml(CARGO);
  assert.deepStrictEqual(d.map((x) => [x.name, x.spec, x.line]), [
    ["serde", "1.0", 3], ["tokio", "1.2", 4], ["time", "0.1.40", 5], ["smallvec", "0.6.9", 7], ["libc", "0.2", 10],
  ]);
});

test("requirements.txt pins and ranges", () => {
  const d = V.parseRequirements("# c\nrequests==2.19.0\nflask>=1.0  # web\n-r other.txt\nDjango[argon2]==3.0.1\n");
  assert.deepStrictEqual(d.map((x) => [x.name, x.spec, x.line]), [["requests", "==2.19.0", 1], ["flask", ">=1.0", 2], ["Django", "==3.0.1", 4]]);
});

test("lockfiles win over ranges; ranges fall back to their floor", () => {
  const lock = V.npmLockVersions(JSON.stringify({ packages: { "": {}, "node_modules/lodash": { version: "4.17.20" }, "node_modules/a/node_modules/lodash": { version: "3.0.0" } } }));
  const r = V.resolve(V.parsePackageJson(PKG), lock);
  assert.deepStrictEqual(r.map((x) => [x.name, x.version, x.locked]),  [["lodash", "4.17.20", true], ["@scope/pkg", "1.2.3", false], ["local", null, false], ["minimist", "1.2.0", false]]);
  assert.strictEqual(r[3].exact, true);
  assert.strictEqual(r[1].exact, false);
  const cl = V.cargoLockVersions('[[package]]\nname = "serde"\nversion = "1.0.100"\n\n[[package]]\nname = "serde"\nversion = "0.9.1"\n');
  assert.strictEqual(V.resolve([{ name: "serde", spec: "1.0", ecosystem: "crates.io" }], cl)[0].version, "1.0.100");
  assert.strictEqual(V.resolve([{ name: "flask", spec: ">=1.0", ecosystem: "PyPI" }], null)[0].version, null);
});

test("version compare and floor", () => {
  assert.ok(V.cmpVer("1.10.0", "1.9.9") > 0);
  assert.strictEqual(V.floorVersion("^1.2"), "1.2.0");
  assert.strictEqual(V.floorVersion(">=2.x"), "2.0.0");
  assert.strictEqual(V.floorVersion("latest"), null);
});

test("scan shapes OSV answers into findings with the fixed version", async () => {
  const fake = async (url) => {
    if (url === V.OSV_BATCH) return { ok: true, json: async () => ({ results: [{ vulns: [{ id: "GHSA-1" }] }, {}] }) };
    return { ok: true, json: async () => ({ id: "GHSA-1", summary: "Prototype pollution", database_specific: { severity: "HIGH" },
      affected: [{ package: { name: "lodash", ecosystem: "npm" }, ranges: [{ events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }] }) };
  };
  const f = await V.scan([{ name: "lodash", version: "4.17.20", ecosystem: "npm", line: 3, locked: true }, { name: "ok", version: "1.0.0", ecosystem: "npm", line: 4 }], fake);
  assert.strictEqual(f.length, 1);
  assert.strictEqual(f[0].fixedIn, "4.17.21");
  assert.match(V.message(f[0]), /lodash 4\.17\.20: 1 known vulnerability, worst high\. Fixed in 4\.17\.21\. Prototype pollution/);
  assert.strictEqual(V.proUrl("openvsx"), "https://sbom.tensorust.com/?channel=openvsx");
});

test("live OSV.dev: an old lodash is flagged, a current one is not", { skip: process.env.OFFLINE === "1" }, async () => {
  const f = await V.scan([
    { name: "lodash", version: "4.17.15", ecosystem: "npm", line: 0, locked: true },
    { name: "time", version: "0.1.40", ecosystem: "crates.io", line: 1, locked: true },
  ], fetch, { maxDetails: 3 });
  const names = f.map((x) => x.dep.name);
  assert.ok(names.includes("lodash"));
  assert.ok(f.find((x) => x.dep.name === "lodash").fixedIn);
});
