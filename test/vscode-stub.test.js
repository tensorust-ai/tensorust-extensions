// Loads both VS Code extensions against a minimal stub of the vscode API and drives hover and diagnostics.
const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");
const path = require("node:path");

function makeStub() {
  const reg = { hovers: [], commands: {}, diags: new Map(), lenses: [], decorations: [] };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Doc {
    constructor(fsPath, text) { this.uri = { fsPath, toString: () => "file://" + fsPath }; this.text = text; this.lines = text.split("\n"); this.lineCount = this.lines.length; }
    getText(r) { if (!r) return this.text; return this.lines[r.start.line].slice(r.start.character, r.end.character); }
    lineAt(i) { return { range: new Range(i, 0, i, this.lines[i].length), text: this.lines[i] }; }
    positionAt(off) { const before = this.text.slice(0, off).split("\n"); return { line: before.length - 1, character: before[before.length - 1].length }; }
    getWordRangeAtPosition(pos, re) {
      const line = this.lines[pos.line];
      const g = new RegExp(re.source, "g");
      let m;
      while ((m = g.exec(line))) if (m.index <= pos.character && pos.character <= m.index + m[0].length) return new Range(pos.line, m.index, pos.line, m.index + m[0].length);
      return undefined;
    }
  }
  const vscode = {
    Range, Doc,
    ThemeColor: class {},
    EventEmitter: class { constructor() { this.event = () => {}; } fire() {} },
    Hover: class { constructor(md) { this.md = md; } },
    CodeLens: class { constructor(r, c) { this.command = c; } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    MarkdownString: class { constructor() { this.value = ""; } appendMarkdown(s) { this.value += s; } },
    Uri: { parse: (s) => s, file: (p) => ({ fsPath: p }) },
    window: {
      visibleTextEditors: [], activeTextEditor: null,
      createTextEditorDecorationType: () => ({ dispose() {} }),
      showInformationMessage: async () => undefined, showWarningMessage: async () => undefined,
      onDidChangeVisibleTextEditors: () => ({ dispose() {} }),
    },
    workspace: {
      textDocuments: [],
      getConfiguration: () => ({ get: (k) => ({ inlinePrices: true, maxFileSizeKB: 512, scanOnOpen: false, severity: "warning" })[k] }),
      onDidChangeTextDocument: () => ({}), onDidChangeConfiguration: () => ({}), onDidOpenTextDocument: () => ({}),
      onDidSaveTextDocument: () => ({}), onDidCloseTextDocument: () => ({}),
      fs: { readFile: async () => { throw new Error("no file"); } },
    },
    languages: {
      registerHoverProvider: (_s, p) => { reg.hovers.push(p); return {}; },
      registerCodeLensProvider: (_s, p) => { reg.lenses.push(p); return {}; },
      createDiagnosticCollection: () => ({ set: (u, l) => reg.diags.set(u.toString(), l), delete() {}, dispose() {} }),
    },
    commands: { registerCommand: (id, fn) => { reg.commands[id] = fn; return {}; } },
    env: { openExternal: () => {} },
  };
  return { vscode, reg };
}

function loadExt(dir, stub) {
  const orig = Module._load;
  Module._load = function (req, ...rest) { return req === "vscode" ? stub : orig.call(this, req, ...rest); };
  try {
    const p = path.join(__dirname, "..", "vscode", dir, "extension.js");
    delete require.cache[p];
    return require(p);
  } finally { Module._load = orig; }
}

const ctx = () => ({ subscriptions: [], globalState: { get: (k, d) => d, update: async () => {} } });

test("LLM Price Lens hover shows prices and the Pro link with the openvsx channel", async () => {
  const { vscode, reg } = makeStub();
  const realFetch = global.fetch;
  global.fetch = async () => { throw new Error("offline"); };
  try {
    loadExt("llm-price-lens", vscode).activate(ctx());
    await new Promise((r) => setTimeout(r, 20));
  } finally { global.fetch = realFetch; }
  assert.ok(reg.commands["llmPriceLens.search"] && reg.commands["llmPriceLens.estimate"]);
  const doc = new vscode.Doc("/x/app.py", 'client.messages.create(model="claude-opus-4-5", max_tokens=10)');
  const h = reg.hovers[0].provideHover(doc, { line: 0, character: 35 });
  assert.ok(h, "hover returned");
  assert.match(h.md.value, /Claude Opus 4\.5/);
  assert.match(h.md.value, /Input \| \$\d/);
  assert.match(h.md.value, /prices\.tensorust\.com\/models\/anthropic\/claude-opus-4-5\?channel=openvsx/);
  assert.strictEqual(reg.hovers[0].provideHover(doc, { line: 0, character: 3 }), null);
});

test("Dependency Vulnerability Lens puts a diagnostic on the vulnerable line (live OSV.dev)", { skip: process.env.OFFLINE === "1" }, async () => {
  const { vscode, reg } = makeStub();
  const doc = new vscode.Doc("/proj/package.json", '{\n  "dependencies": {\n    "lodash": "4.17.15",\n    "left-pad": "1.3.0"\n  }\n}');
  vscode.window.activeTextEditor = { document: doc };
  loadExt("dep-vuln-lens", vscode).activate(ctx());
  await reg.commands["depVulnLens.scan"]();
  const list = reg.diags.get(doc.uri.toString());
  assert.ok(list && list.length === 1, "one vulnerable dependency");
  assert.strictEqual(list[0].range.start.line, 2);
  assert.match(list[0].message, /^lodash 4\.17\.15: \d+ known vulnerabilit/);
  const lenses = reg.lenses[0].provideCodeLenses(doc);
  assert.strictEqual(lenses[1].command.command, "depVulnLens.pro");
});
