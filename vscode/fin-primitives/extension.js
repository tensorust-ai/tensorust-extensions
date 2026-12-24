"use strict";
const vscode = require("vscode");
const path = require("path");
const KEY = "FIN_PRIMITIVES_PRO_KEY", LABEL = "fin-primitives";
const FREE = "https://fin.tensorust.com/api/checkout?product=fin&plan=free&channel=openvsx";

async function activate(ctx) {
  const script = path.join(ctx.extensionPath, "server", "dist", "mcp.mjs");
  const version = ctx.extension.packageJSON.version;
  const changed = new vscode.EventEmitter();
  ctx.subscriptions.push(changed);
  // The editor's own Node runs the bundled server, so nothing else has to be installed.
  const env = async () => {
    const key = await ctx.secrets.get(KEY);
    return { ELECTRON_RUN_AS_NODE: "1", ...(key ? { [KEY]: key } : {}) };
  };

  const cursor = vscode.cursor && vscode.cursor.mcp;
  const register = async () => {
    if (cursor && cursor.registerServer) {
      try { cursor.unregisterServer(LABEL); } catch { /* not registered yet */ }
      cursor.registerServer({ name: LABEL, server: { command: process.execPath, args: [script, "mcp"], env: await env() } });
    } else changed.fire();
  };
  if (cursor && cursor.registerServer) await register();
  else if (vscode.lm && vscode.lm.registerMcpServerDefinitionProvider) {
    ctx.subscriptions.push(vscode.lm.registerMcpServerDefinitionProvider("tensorust.fin-primitives", {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: async () => [new vscode.McpStdioServerDefinition(LABEL, process.execPath, [script, "mcp"], await env(), version)],
    }));
  }

  const command = (id, fn) => ctx.subscriptions.push(vscode.commands.registerCommand(id, fn));
  command("finPrimitives.getKey", () => vscode.env.openExternal(vscode.Uri.parse(FREE)));
  command("finPrimitives.setKey", async () => {
    const key = await vscode.window.showInputBox({
      title: "fin-primitives key", password: true, ignoreFocusOut: true, placeHolder: "fpp_live_...",
      prompt: "Stored in the editor's secret storage. Leave empty to remove it.",
      validateInput: (v) => (!v.trim() || v.trim().startsWith("fpp_") ? undefined : "A key starts with fpp_live_"),
    });
    if (key === undefined) return;
    if (key.trim()) await ctx.secrets.store(KEY, key.trim()); else await ctx.secrets.delete(KEY);
    await register();
    vscode.window.showInformationMessage(key.trim() ? "Key saved. Your AI agent can run backtests and sweeps now." : "Key removed.");
  });
  command("finPrimitives.copyConfig", async () => {
    await vscode.env.clipboard.writeText(JSON.stringify({ mcpServers: { [LABEL]: { command: "npx", args: ["-y", "fin-primitives", "mcp"] } } }, null, 2));
    vscode.window.showInformationMessage("MCP config copied.");
  });
}

module.exports = { activate, deactivate() {} };
