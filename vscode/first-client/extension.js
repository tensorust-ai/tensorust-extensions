// First Client in your editor. A search runs only when you ask for one. It sends the city, the trade and the word "openvsx".
"use strict";
const vscode = require("vscode");
const os = require("node:os");
const { randomBytes } = require("node:crypto");
const { MCP, NAME, TRADES, searchUrl, siteUrl, slim, events, settingsFile, snippet, cursorLink, addServer } = require("./core.js");
const { page } = require("./view.js");

const VIEW = "firstClient.search", AGREED = "firstClient.assistant", LAST = "firstClient.last";
const say = (text, ...buttons) => vscode.window.showInformationMessage(text, ...buttons);

function activate(context) {
  const version = context.extension.packageJSON.version, agent = `first-client-editor/${version}`;
  let view, run, n = 0, state = { n: 0, ...(context.globalState.get(LAST) ?? { loc: "", trade: "any" }), cards: [], running: false };
  const push = () => view?.webview.postMessage(state);

  async function search(loc, trade) {
    loc = String(loc ?? "").trim().slice(0, 120); trade = TRADES[trade] ? trade : "any";
    if (!loc) return;
    run?.abort();
    const mine = run = new AbortController(), timer = setTimeout(() => mine.abort("slow"), 60_000);
    const s = state = { n: ++n, loc, trade, cards: [], running: true, checked: 0, all: siteUrl(loc, trade) };
    context.globalState.update(LAST, { loc, trade });
    const change = (o) => { Object.assign(s, o); if (state === s) push(); };
    push();
    try {
      const r = await fetch(searchUrl(loc, trade), { headers: { "user-agent": agent, accept: "application/x-ndjson" }, signal: mine.signal });
      if (!r.ok || !r.body) throw new Error(String(r.status));
      let ended = false;
      for await (const e of events(r.body)) {
        if (e.t === "area") change({ where: e.label });
        else if (e.t === "check") change({ checked: e.n });
        else if (e.t === "hit") change({ cards: [...s.cards, { ...slim(e.card), url: siteUrl(loc, trade, e.card.id) }] });
        else if (e.t === "done") { ended = true; change({ checked: Math.max(s.checked, e.checked), more: e.more_likely }); }
        else if (e.t === "error") { ended = true; change({ error: e.message }); }
      }
      if (!ended) change({ error: "The search stopped early. Try again." });
    } catch (e) {
      if (mine !== run) return; // a newer search took over
      change({ error: e.message === "429" ? "That was a lot of searches. Wait a minute and try again." : mine.signal.reason === "slow" ? "The search took too long. Try again." : "We could not reach the search. Check your connection and try again." });
    } finally { clearTimeout(timer); change({ running: false }); }
  }

  async function find(loc, trade) {
    if (typeof loc !== "string") {
      loc = await vscode.window.showInputBox({ title: "Find businesses that need a website (1 of 2)", prompt: "US city and state, or a ZIP code", placeHolder: "Dayton, OH", value: state.loc, ignoreFocusOut: true, validateInput: (v) => (v.trim() ? null : "Type a city or a ZIP code") });
      if (!loc) return;
      const items = Object.entries(TRADES).map(([id, [label]]) => ({ id, label }));
      const picked = await vscode.window.showQuickPick(items, { title: "Find businesses that need a website (2 of 2)", placeHolder: "Pick a trade", ignoreFocusOut: true });
      if (!picked) return;
      trade = picked.id;
    }
    await vscode.commands.executeCommand(`${VIEW}.focus`);
    await search(loc, trade);
    return state.cards.length;
  }

  /* The assistant of the editor. Nothing is added before the person says yes. */
  const changed = new vscode.EventEmitter(), agreed = () => context.globalState.get(AGREED) === true;
  const provider = typeof vscode.lm?.registerMcpServerDefinitionProvider === "function" && typeof vscode.McpHttpServerDefinition === "function";
  if (provider) context.subscriptions.push(vscode.lm.registerMcpServerDefinitionProvider("firstClient.server", {
    onDidChangeMcpServerDefinitions: changed.event,
    provideMcpServerDefinitions: () => (agreed() ? [new vscode.McpHttpServerDefinition("First Client", vscode.Uri.parse(MCP), {}, version)] : []),
  }));
  const copyEntry = async (key) => { await vscode.env.clipboard.writeText(snippet(key)); say("Copied. Open the MCP settings of your assistant, add a server and paste it."); return "copied"; };
  const TRY = 'Then ask it: "Find barbershops in Dayton, OH that need a website."';

  async function connect() {
    const app = vscode.env.appName, known = settingsFile(app, os.homedir()), cursor = vscode.env.uriScheme === "cursor" || /cursor|grok build/i.test(app);
    const detail = `Your assistant can then search for businesses while you chat. Searching is free and needs no account. It talks to ${MCP.split("?")[0]}${known ? `\n\nThis adds one entry to ${known.file}.` : ""}`;
    const answer = await vscode.window.showInformationMessage(`Connect First Client to the assistant in ${app}?`, { modal: true, detail }, "Connect", "Copy the settings");
    if (!answer) return;
    if (answer !== "Connect") return copyEntry(known?.key);
    if (cursor) { await vscode.env.openExternal(vscode.Uri.parse(cursorLink())); return "asked"; }
    if (known) {
      const r = await addServer(known.file, known.key).catch(() => "unreadable");
      if (r === "unreadable") { await copyEntry(known.key); say(`We left ${known.file} as it is, because we could not read it. The settings are copied: paste them yourself.`); return r; }
      say(r === "there" ? `${NAME} is already connected. ${TRY}` : `Connected. Refresh the MCP servers of your assistant. ${TRY}`);
      return r;
    }
    if (provider) { await context.globalState.update(AGREED, true); changed.fire(); say(`Connected. ${TRY}`); return "provided"; }
    return copyEntry();
  }

  context.subscriptions.push(changed, { dispose: () => run?.abort() },
    vscode.commands.registerCommand("firstClient.find", find),
    vscode.commands.registerCommand("firstClient.connect", connect),
    vscode.window.registerWebviewViewProvider(VIEW, {
      resolveWebviewView(v) {
        view = v;
        v.webview.options = { enableScripts: true, localResourceRoots: [], enableCommandUris: ["firstClient.connect"] };
        v.webview.onDidReceiveMessage((m) => { if (m?.t === "ready") push(); else if (m?.t === "find") search(m.loc, m.trade); });
        v.onDidDispose(() => { if (view === v) view = undefined; });
        v.webview.html = page(randomBytes(16).toString("hex"));
      },
    }));
  return { find, state: () => state }; // for the test
}
module.exports = { activate, deactivate() {} };
