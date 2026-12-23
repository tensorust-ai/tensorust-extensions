// The whole extension against the live search, with a stand-in for the editor. Needs a connection: SMOKE=1 npm test
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), Module = require("node:module"), fs = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
test("search and connect, end to end", { skip: !process.env.SMOKE }, async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "fc-")), said = [], posted = [], opened = [], commands = {}, store = {}; let provider, answer = "Connect", clip = "", clientMessage;
  class EventEmitter { constructor() { this.event = (f) => { this.f = f; }; } fire() { this.f?.(); } dispose() {} }
  const vscode = {
    EventEmitter, Uri: { parse: (s) => ({ toString: () => s }) }, McpHttpServerDefinition: class { constructor(label, uri, headers, version) { Object.assign(this, { label, uri, headers, version }); } },
    env: { appName: "Visual Studio Code", uriScheme: "vscode", clipboard: { writeText: async (t) => { clip = t; } }, openExternal: async (u) => opened.push(String(u)) },
    lm: { registerMcpServerDefinitionProvider: (id, p) => { provider = p; return {}; } },
    commands: { registerCommand: (id, f) => { commands[id] = f; return {}; }, executeCommand: async (id) => { said.push(id); } },
    window: { showInformationMessage: async (t, ...a) => { said.push(t); return a[0]?.modal ? answer : undefined; }, registerWebviewViewProvider: (id, p) => { const v = { webview: { postMessage: (m) => posted.push(structuredClone(m)), onDidReceiveMessage: (f) => { clientMessage = f; } }, onDidDispose() {} }; p.resolveWebviewView(v); vscode.view = v; return {}; } },
  };
  const load = Module._load; Module._load = (n, ...a) => (n === "vscode" ? vscode : load(n, ...a));
  const homedir = os.homedir; os.homedir = () => home;
  try {
    const ext = require("../extension.js").activate({ extension: { packageJSON: { version: "0.0.0" } }, globalState: { get: (k) => store[k], update: async (k, v) => { store[k] = v; } }, subscriptions: [] });
    clientMessage({ t: "ready" }); assert.equal(posted.at(-1).n, 0);
    assert((await commands["firstClient.find"]("Dayton, OH", "barbers")) > 0);
    const s = posted.at(-1); assert.equal(s.running, false); assert.equal(s.cards.length, ext.state().cards.length); assert(!JSON.stringify(s).includes('"name"')); console.log(s.where, s.checked, s.cards.length, JSON.stringify(s.cards[0]));
    assert.equal(provider.provideMcpServerDefinitions().length, 0, "nothing before the person says yes");
    answer = undefined; assert.equal(await commands["firstClient.connect"](), undefined); assert.equal(provider.provideMcpServerDefinitions().length, 0);
    answer = "Connect"; assert.equal(await commands["firstClient.connect"](), "provided"); assert.equal(provider.provideMcpServerDefinitions().length, 1);
    vscode.env.appName = "Cursor"; vscode.env.uriScheme = "cursor"; assert.equal(await commands["firstClient.connect"](), "asked"); assert.match(opened[0], /^cursor:\/\//);
    vscode.env.uriScheme = "windsurf"; vscode.env.appName = "Windsurf"; assert.equal(await commands["firstClient.connect"](), "added"); assert.equal(await commands["firstClient.connect"](), "there");
    vscode.env.uriScheme = "trae"; vscode.env.appName = "Trae"; vscode.lm = undefined; answer = "Copy the settings"; assert.equal(await commands["firstClient.connect"](), "copied"); assert(JSON.parse(clip).mcpServers["first-client"].url);
  } finally { Module._load = load; os.homedir = homedir; await fs.rm(home, { recursive: true, force: true }); }
});
