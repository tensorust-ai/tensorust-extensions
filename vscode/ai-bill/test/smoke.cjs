// Starts the built add-on with a stand-in for the editor. Run by hand: node test/smoke.cjs
const Module = require('node:module'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-bill-smoke-'));
const item = { show() {} }, commands = {}, panel = { webview: {}, reveal() {}, onDidDispose() {} };
let copied = '';
const vscode = { StatusBarAlignment: { Right: 2 }, ViewColumn: { Active: 1 }, env: { clipboard: { writeText: async (t) => { copied = t; } } },
  commands: { registerCommand: (n, f) => { commands[n] = f; return {}; } },
  window: { state: { focused: true }, createStatusBarItem: () => item, createWebviewPanel: () => panel, showInformationMessage() {} }, workspace: { getConfiguration: () => ({ get: () => true }), onDidChangeConfiguration: () => ({}) }, EventEmitter: class { fire() {} } };
const load = Module._load; Module._load = (n, ...a) => (n === 'vscode' ? vscode : load(n, ...a));
const logs = path.join(dir, 'projects', 'p'); fs.mkdirSync(logs, { recursive: true });
fs.writeFileSync(path.join(logs, 's.jsonl'), JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), requestId: 'r', message: { id: 'm', model: 'claude-opus-5-6', usage: { input_tokens: 1000000, output_tokens: 0 } } }) + '\n');
process.env.CLAUDE_CONFIG_DIR = dir; process.env.CODEX_HOME = path.join(dir, 'none');
const ext = require('../dist/extension.js');
(async () => {
  ext.activate({ globalStorageUri: { fsPath: path.join(dir, 'store') }, extensionPath: path.join(__dirname, '..'), subscriptions: [] });
  await commands['aiBill.open'](); await commands['aiBill.share']();
  ext.deactivate();
  console.log(item.text, '|', panel.webview.html.includes('claude-opus-5-6'), '|', copied.split('\n')[0]);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(item.text.includes('today') && !item.text.includes('$0.00') ? 0 : 1);
})();
