const test = require("node:test"), assert = require("node:assert/strict"), Module = require("module"), path = require("path"), fs = require("fs"), os = require("os"), { spawn } = require("child_process");
const root = path.join(__dirname, "../vscode/fin-primitives");
function load(kind) {
  const servers = [], commands = {}, store = {}, opened = []; let provider, input;
  const vscode = { EventEmitter: class { fire() { this.n = (this.n || 0) + 1; } dispose() {} }, Uri: { parse: (x) => x }, env: { openExternal: (u) => opened.push(u), clipboard: { writeText: async (t) => (store.clip = t) } },
    window: { showInputBox: async () => input, showInformationMessage() {} }, commands: { registerCommand: (id, f) => ((commands[id] = f), { dispose() {} }) }, McpStdioServerDefinition: class { constructor(label, command, args, env, version) { Object.assign(this, { label, command, args, env, version }); } } };
  if (kind === "cursor") vscode.cursor = { mcp: { registerServer: (s) => servers.push(s), unregisterServer() {} } }; else if (kind === "vscode") vscode.lm = { registerMcpServerDefinitionProvider: (id, p) => ((provider = { id, ...p }), { dispose() {} }) };
  const orig = Module._load; Module._load = function (n, ...r) { return n === "vscode" ? vscode : orig.call(this, n, ...r); };
  delete require.cache[path.join(root, "extension.js")]; const ext = require(path.join(root, "extension.js")); Module._load = orig;
  const ctx = { extensionPath: root, subscriptions: [], extension: { packageJSON: require(path.join(root, "package.json")) }, secrets: { get: async (k) => store[k], store: async (k, v) => (store[k] = v), delete: async (k) => delete store[k] } };
  return { ext, ctx, servers, commands, store, opened, provider: () => provider, type: (v) => (input = v) };
}
const ask = (s, msgs) => new Promise((ok) => { const p = spawn(s.command, s.args, { env: { ...process.env, ...s.env } }); let o = ""; p.stdout.on("data", (d) => (o += d)); p.on("close", () => ok(o.trim().split("\n").map(JSON.parse))); p.stdin.end(msgs.map((m) => JSON.stringify(m)).join("\n") + "\n"); });
test("fin-primitives: standard editors get a working server", async () => {
  const x = load("vscode"); await x.ext.activate(x.ctx); assert.equal(x.provider().id, x.ctx.extension.packageJSON.contributes.mcpServerDefinitionProviders[0].id);
  const [s] = await x.provider().provideMcpServerDefinitions(), f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fpx-")), "a.csv"); fs.writeFileSync(f, "date,close\n1,1\n2,2\n3,3\n");
  const r = await ask(s, [{ id: 1, method: "tools/list" }, { id: 2, method: "tools/call", params: { name: "compute_indicator", arguments: { file: f, indicator: "sma", params: [3] } } }, { id: 3, method: "tools/call", params: { name: "backtest", arguments: { file: f, strategy: {} } } }]), g = (i) => r.find((y) => y.id === i).result;
  assert.equal(g(1).tools.length, 7); assert.equal(JSON.parse(g(2).content[0].text).values.at(-1).value, 2); assert.match(g(3).content[0].text, /channel=openvsx/);
});
test("fin-primitives: Cursor, and the key reaches the server", async () => {
  const x = load("cursor"); await x.ext.activate(x.ctx); assert.equal(x.servers.length, 1); assert.ok(!x.servers[0].server.env.FIN_PRIMITIVES_PRO_KEY);
  x.type("fpp_live_a "); await x.commands["finPrimitives.setKey"](); assert.equal(x.servers.at(-1).server.env.FIN_PRIMITIVES_PRO_KEY, "fpp_live_a"); x.type(""); await x.commands["finPrimitives.setKey"](); assert.ok(!x.servers.at(-1).server.env.FIN_PRIMITIVES_PRO_KEY);
  await x.commands["finPrimitives.getKey"](); assert.match(x.opened[0], /plan=free&channel=openvsx/); await x.commands["finPrimitives.copyConfig"](); assert.ok(JSON.parse(x.store.clip).mcpServers);
  assert.deepEqual(Object.keys(x.commands).sort(), x.ctx.extension.packageJSON.contributes.commands.map((c) => c.command).sort());
});
test("fin-primitives: an editor without MCP still loads", async () => { const x = load("none"); await x.ext.activate(x.ctx); assert.equal(Object.keys(x.commands).length, 3); });
