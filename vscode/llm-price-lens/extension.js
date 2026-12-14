// LLM Price Lens for VS Code and compatible editors (Cursor, Windsurf, VSCodium).
const vscode = require("vscode");
const P = require("./prices-core.js");
const bundled = require("./media/prices.json");

const CHANNEL = "openvsx";
const DAY = 24 * 3600 * 1000;
const WORD = /[A-Za-z0-9][A-Za-z0-9._:/@-]*[A-Za-z0-9]/;

let doc = bundled;
let typingTimer = null;
let index = P.buildIndex(doc);
let re = P.keyRegex(index, 4);
const deco = vscode.window.createTextEditorDecorationType({
  after: { color: new vscode.ThemeColor("editorCodeLens.foreground"), margin: "0 0 0 0.6em", fontStyle: "italic" },
});

function setTable(t) {
  doc = t;
  index = P.buildIndex(doc);
  re = P.keyRegex(index, 4);
}

async function refresh(ctx, force) {
  const at = ctx.globalState.get("fetchedAt", 0);
  const cached = ctx.globalState.get("table");
  if (!force && cached && Date.now() - at < DAY) return setTable(cached);
  try {
    const r = await fetch(P.PRICES_URL);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const raw = await r.json();
    if (!P.isValidTable(raw)) throw new Error("unexpected table");
    const slim = P.slim(raw);
    await ctx.globalState.update("table", slim);
    await ctx.globalState.update("fetchedAt", Date.now());
    setTable(slim);
  } catch (_) {
    if (cached) setTable(cached);
  }
}

function card(models) {
  const m = models[0];
  const md = new vscode.MarkdownString();
  md.isTrusted = false;
  md.appendMarkdown(`**${m.name}** · ${m.provider}${m.status === "retired" ? " · _retired_" : ""}\n\n`);
  md.appendMarkdown(`| | USD per 1M tokens |\n|---|---:|\n| Input | ${P.fmtUsd(m.input)} |\n| Output | ${P.fmtUsd(m.output)} |\n`);
  if (m.cache_read != null) md.appendMarkdown(`| Cache read | ${P.fmtUsd(m.cache_read)} |\n`);
  if (m.cache_write != null) md.appendMarkdown(`| Cache write | ${P.fmtUsd(m.cache_write)} |\n`);
  if (m.batch_input != null) md.appendMarkdown(`| Batch in / out | ${P.fmtUsd(m.batch_input)} / ${P.fmtUsd(m.batch_output)} |\n`);
  const ex = P.cost(m, 10000, 1000);
  if (ex != null) md.appendMarkdown(`\n10k tokens in + 1k out: **${P.fmtUsd(ex)}** per call, ${P.fmtUsd(ex * 1e6)} per million calls\n`);
  const alts = [...models.slice(1), ...P.alternatives(index, m)]
    .filter((x, i, a) => x !== m && a.indexOf(x) === i && x.status !== "retired" && P.blended(x) < P.blended(m))
    .sort((a, b) => P.blended(a) - P.blended(b))
    .slice(0, 3);
  if (alts.length) md.appendMarkdown(`\nCheaper elsewhere: ${alts.map((a) => `${a.provider} ${P.fmtUsd(a.input)}/${P.fmtUsd(a.output)}`).join(", ")}\n`);
  md.appendMarkdown(`\nChecked ${m.checked || "n/a"}${m.source_url ? ` · [provider page](${m.source_url})` : ""}\n\n`);
  md.appendMarkdown(`[Hourly prices, full price history and change alerts: LLM Prices Pro](${P.upgradeUrl(CHANNEL, m)})`);
  return md;
}

function decorate(editor) {
  if (!editor) return;
  const cfg = vscode.workspace.getConfiguration("llmPriceLens");
  const text = editor.document.getText();
  if (!cfg.get("inlinePrices") || text.length > cfg.get("maxFileSizeKB") * 1024) return editor.setDecorations(deco, []);
  const ranges = [];
  const seenLines = new Set();
  for (const h of P.findAll(re, text)) {
    const models = P.lookup(index, h.key);
    if (!models.length) continue;
    const end = editor.document.positionAt(h.end);
    if (seenLines.has(end.line)) continue;
    seenLines.add(end.line);
    const m = models[0];
    const line = editor.document.lineAt(end.line);
    ranges.push({
      range: new vscode.Range(end.line, line.range.end.character, end.line, line.range.end.character),
      renderOptions: { after: { contentText: `${m.name}: ${P.fmtUsd(m.input)} in / ${P.fmtUsd(m.output)} out per 1M` } },
    });
    if (ranges.length >= 500) break;
  }
  editor.setDecorations(deco, ranges);
}

function item(m) {
  return {
    label: m.name,
    description: `${m.provider} · ${P.fmtUsd(m.input)} in / ${P.fmtUsd(m.output)} out per 1M`,
    detail: m.model + (m.status === "retired" ? " (retired)" : ""),
    model: m,
  };
}

async function pickModel(placeHolder) {
  const qp = vscode.window.createQuickPick();
  qp.placeholder = placeHolder;
  qp.matchOnDescription = true;
  qp.matchOnDetail = true;
  qp.items = doc.models.filter((m) => m.status !== "retired").slice().sort((a, b) => P.blended(a) - P.blended(b)).map(item);
  const picked = await new Promise((resolve) => {
    qp.onDidAccept(() => { resolve(qp.selectedItems[0]); qp.hide(); });
    qp.onDidHide(() => resolve(undefined));
    qp.show();
  });
  qp.dispose();
  return picked && picked.model;
}

async function showModel(m) {
  const pro = "LLM Prices Pro";
  const choice = await vscode.window.showInformationMessage(
    `${m.name} (${m.provider}): ${P.fmtUsd(m.input)} input, ${P.fmtUsd(m.output)} output per 1M tokens. Checked ${m.checked || "n/a"}.`,
    pro, "Provider page");
  if (choice === pro) vscode.env.openExternal(vscode.Uri.parse(P.upgradeUrl(CHANNEL, m)));
  if (choice === "Provider page" && m.source_url) vscode.env.openExternal(vscode.Uri.parse(m.source_url));
}

function activate(ctx) {
  refresh(ctx, false).then(() => vscode.window.visibleTextEditors.forEach(decorate));
  ctx.subscriptions.push(
    deco,
    vscode.languages.registerHoverProvider({ scheme: "*" }, {
      provideHover(document, position) {
        const range = document.getWordRangeAtPosition(position, WORD);
        if (!range) return null;
        const word = document.getText(range);
        let models = P.lookup(index, word);
        if (!models.length) {
          const hit = P.findAll(re, word)[0];
          if (hit) models = P.lookup(index, hit.key);
        }
        return models.length ? new vscode.Hover(card(models), range) : null;
      },
    }),
    vscode.commands.registerCommand("llmPriceLens.search", async () => {
      const m = await pickModel("Search LLM models by name, provider or id");
      if (m) showModel(m);
    }),
    vscode.commands.registerCommand("llmPriceLens.estimate", async () => {
      const m = await pickModel("Model to price");
      if (!m) return;
      const tin = Number(await vscode.window.showInputBox({ prompt: "Input tokens per call", value: "10000" }));
      const tout = Number(await vscode.window.showInputBox({ prompt: "Output tokens per call", value: "1000" }));
      const calls = Number(await vscode.window.showInputBox({ prompt: "Calls per month", value: "100000" }));
      if (![tin, tout, calls].every((v) => isFinite(v) && v >= 0)) return;
      const per = P.cost(m, tin, tout);
      const pro = "LLM Prices Pro";
      const c = await vscode.window.showInformationMessage(
        `${m.name}: ${P.fmtUsd(per)} per call, ${P.fmtUsd(per * calls)} per month at ${calls.toLocaleString("en-US")} calls. ` +
          `For your real bill from a usage export and the cheapest provider mix, use LLM Prices Pro.`,
        pro);
      if (c === pro) vscode.env.openExternal(vscode.Uri.parse(P.upgradeUrl(CHANNEL)));
    }),
    vscode.commands.registerCommand("llmPriceLens.refresh", async () => {
      await refresh(ctx, true);
      vscode.window.visibleTextEditors.forEach(decorate);
      vscode.window.showInformationMessage(`LLM Price Lens: ${doc.models.length} models, table of ${doc.generated || "n/a"}.`);
    }),
    vscode.window.onDidChangeVisibleTextEditors((eds) => eds.forEach(decorate)),
    vscode.workspace.onDidChangeTextDocument((e) => {
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => {
        const ed = vscode.window.visibleTextEditors.find((x) => x.document === e.document);
        if (ed) decorate(ed);
      }, 400);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("llmPriceLens")) vscode.window.visibleTextEditors.forEach(decorate);
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
