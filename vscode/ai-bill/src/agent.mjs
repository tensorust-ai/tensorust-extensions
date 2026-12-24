// Gives the editor's AI agent the cost tools. The editor's own Node runs the bundled server.
import * as vscode from 'vscode';
import path from 'node:path';

const KEY = 'LLM_PRICES_KEY', NAME = 'ai-coding-cost';

export async function agentTools(context) {
  const script = path.join(context.extensionPath, 'dist', 'mcp.js'), changed = new vscode.EventEmitter(), cursor = vscode.cursor?.mcp;
  const on = () => vscode.workspace.getConfiguration('aiBill').get('agentTools', true);
  const env = async () => { const key = await context.secrets.get(KEY); return { ELECTRON_RUN_AS_NODE: '1', ...(key ? { [KEY]: key } : {}) }; };
  const apply = async () => {
    if (!cursor?.registerServer) { changed.fire(); return; }
    try { cursor.unregisterServer(NAME); } catch { /* was not registered */ }
    if (on()) cursor.registerServer({ name: NAME, server: { command: process.execPath, args: [script], env: await env() } });
  };
  if (!cursor?.registerServer && vscode.lm?.registerMcpServerDefinitionProvider) context.subscriptions.push(vscode.lm.registerMcpServerDefinitionProvider('tensorust.ai-bill', {
    onDidChangeMcpServerDefinitions: changed.event,
    provideMcpServerDefinitions: async () => (on() ? [new vscode.McpStdioServerDefinition(NAME, process.execPath, [script], await env(), context.extension.packageJSON.version)] : []),
  }));
  context.subscriptions.push(changed,
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('aiBill.agentTools')) apply(); }),
    vscode.commands.registerCommand('aiBill.getPro', () => vscode.env.openExternal(vscode.Uri.parse('https://prices.tensorust.com/checkout?plan=pro&channel=ai-bill'))),
    vscode.commands.registerCommand('aiBill.setKey', async () => {
      const key = await vscode.window.showInputBox({ title: 'LLM Prices Pro key', password: true, ignoreFocusOut: true, prompt: "Stored in the editor's secret storage. Leave empty to remove it." });
      if (key === undefined) return;
      if (key.trim()) await context.secrets.store(KEY, key.trim()); else await context.secrets.delete(KEY);
      await apply();
      vscode.window.showInformationMessage(key.trim() ? 'Key saved. Ask your AI agent to lower your AI bill.' : 'Key removed.');
    }));
  await apply();
}
