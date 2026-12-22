import * as vscode from 'vscode';
import path from 'node:path';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { usd } from './core.mjs';
import { html, shareText } from './view.mjs';

const EVERY = 60_000;
let report, panel, running, timer;

export function activate(context) {
  const item = vscode.window.createStatusBarItem('aiBill', vscode.StatusBarAlignment.Right, 90);
  item.name = 'AI Bill';
  item.command = 'aiBill.open';
  item.text = '$(credit-card) AI Bill';
  item.tooltip = 'Reading your Claude Code and Codex sessions';
  item.show();
  const dir = context.globalStorageUri.fsPath;
  fs.mkdirSync(dir, { recursive: true });

  const draw = () => {
    if (!panel || !report) return;
    panel.webview.html = html(report, randomBytes(16).toString('hex'));
  };
  const refresh = () => (running ??= new Promise((done) => {
    const worker = new Worker(path.join(context.extensionPath, 'dist', 'worker.js'), { workerData: { cache: path.join(dir, 'usage.json') } });
    worker.once('message', (r) => {
      report = r;
      item.text = `$(credit-card) ${usd(r.today.usd)} today`;
      item.tooltip = `AI Bill\n30 days: ${usd(r.month.usd)}, ${usd(r.month.twice)} of it paid twice\nAt API list prices. Click for details.`;
      draw();
    });
    worker.once('error', (e) => { item.tooltip = `AI Bill could not read your sessions: ${e.message}`; });
    worker.once('exit', () => { running = undefined; done(); });
  }));
  const open = async () => {
    if (panel) { panel.reveal(); return; }
    panel = vscode.window.createWebviewPanel('aiBill', 'AI Bill', vscode.ViewColumn.Active, { enableCommandUris: ['aiBill.share'] });
    panel.onDidDispose(() => { panel = undefined; }, null, context.subscriptions);
    if (report) draw();
    else panel.webview.html = '<p>Reading your sessions. The first time can take a minute.</p>';
    await refresh();
  };
  const share = async () => {
    if (!report) return;
    await vscode.env.clipboard.writeText(shareText(report));
    vscode.window.showInformationMessage('Copied. No project names are in it.');
  };
  timer = setInterval(() => { if (vscode.window.state.focused) refresh(); }, EVERY);
  context.subscriptions.push(item, { dispose: () => clearInterval(timer) },
    vscode.commands.registerCommand('aiBill.open', open),
    vscode.commands.registerCommand('aiBill.share', share));
  refresh();
}

export function deactivate() { clearInterval(timer); }
