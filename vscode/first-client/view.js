// The side view: a form, the covered cards, and links to the site. It has no network access of its own.
"use strict";
const { TRADES } = require("./core.js");

const CSS = `
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;padding:12px 14px 28px;font:var(--vscode-font-size,13px)/1.45 var(--vscode-font-family,system-ui,sans-serif);color:var(--vscode-foreground)}
h1{font-size:1.25em;line-height:1.25;margin:0 0 10px;font-weight:600}
label{display:block;margin:0 0 4px;font-weight:600}
input,select{width:100%;height:32px;margin:0 0 10px;padding:0 8px;font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,var(--vscode-widget-border,#8886));border-radius:4px}
select{color:var(--vscode-dropdown-foreground);background:var(--vscode-dropdown-background)}
input::placeholder{color:var(--vscode-input-placeholderForeground)}
input:focus,select:focus,button:focus-visible,a:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:1px}
.btn{display:block;width:100%;padding:8px 12px;border:1px solid var(--vscode-button-border,transparent);border-radius:4px;font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer;color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
.btn:hover{background:var(--vscode-button-hoverBackground);color:var(--vscode-button-foreground);text-decoration:none}
.btn.two{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}
.btn.two:hover{background:var(--vscode-button-secondaryHoverBackground)}
.soft{color:var(--vscode-descriptionForeground)}
p{margin:0}.free{margin:8px 0 0}
#start{margin:22px 0 0;padding:0;list-style:none;counter-reset:n;display:grid;gap:12px}
#start li{counter-increment:n;display:grid;grid-template-columns:24px 1fr;gap:10px}
#start li:before{content:counter(n);width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-weight:700;color:var(--vscode-badge-foreground);background:var(--vscode-badge-background)}
#status{margin:18px 0 0;font-weight:600}#status.bad{color:var(--vscode-errorForeground)}
#covered{margin:4px 0 0}
#cards{list-style:none;margin:0;padding:0;display:grid;gap:18px;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))}
#cards:not(:empty){margin-top:14px}
.shop{display:flex;flex-direction:column;background:var(--vscode-editorWidget-background,var(--vscode-editor-background));border:1px solid var(--vscode-contrastBorder,var(--vscode-widget-border,#8884));border-radius:6px 6px 4px 4px}
.awning{height:18px;margin:-1px -5px 0;border-radius:3px 3px 0 0;background:repeating-linear-gradient(90deg,var(--aw) 0 16px,#fff3dc 16px 32px);-webkit-mask:radial-gradient(circle at 8px 10px,#000 8px,transparent 8.5px) 0 0/16px 18px repeat-x,linear-gradient(#000 0 0) 0 0/100% 10px no-repeat}
body.vscode-light .awning{background:repeating-linear-gradient(90deg,var(--aw) 0 16px,#ecdcb9 16px 32px)}
.in{display:flex;flex-direction:column;gap:9px;padding:10px 12px 12px;flex:1}
.sign{padding:8px 10px;border-radius:3px;color:#1a1511;background:#ecdcb9}
.sign b{display:block;font-size:1.05em}.sign span{font-size:.9em;color:#5a4c36}
ul.bad{margin:0;padding:0 0 0 17px}ul.bad li:first-child{font-weight:600}
.price b{font-size:1.2em}
.btn:is(a){margin-top:auto}
#more{display:grid;gap:8px;margin-top:18px}
@media(prefers-reduced-motion:no-preference){.shop{animation:in .25s ease-out}@keyframes in{from{opacity:0;transform:translateY(6px)}}}`;

function client() {
  const editor = acquireVsCodeApi(), $ = (id) => document.getElementById(id), loc = $("loc"), trade = $("trade");
  let n = -1;
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k != null && k !== "")); return e; };
  const link = (text, href, cls) => { const a = el("a", cls, text); a.href = href; return a; };
  function card(c) {
    const awning = el("div", "awning"); awning.setAttribute("aria-hidden", "true"); awning.style.setProperty("--aw", c.colour);
    const li = el("li", "shop", awning, el("div", "in",
      el("div", "sign", el("b", "", c.title), el("span", "", "Name covered until you open it")),
      el("ul", "bad", ...c.problems.map((p) => el("li", "", p))),
      el("div", "price", el("div", "soft", "What to charge"), el("b", "", c.price), c.scope && el("div", "soft", c.scope)),
      el("div", "soft", [c.reach && `Reach them by ${c.reach}.`, c.left ? `${c.left} of 3 spots left.` : "All 3 spots taken."].filter(Boolean).join(" ")),
      c.left ? link("Open this business", c.url, "btn") : null));
    li.dataset.id = c.id; return li;
  }
  addEventListener("message", ({ data: s }) => {
    if (typeof s?.n !== "number") return; // editors send messages of their own
    if (s.n !== n) { n = s.n; $("cards").textContent = ""; if (document.activeElement !== loc || !loc.value) loc.value = s.loc; trade.value = s.trade; }
    const have = $("cards").children.length;
    s.cards.slice(have).forEach((c) => $("cards").append(card(c)));
    const k = s.cards.length, where = s.where || s.loc, ran = s.n > 0;
    $("start").hidden = ran; $("status").hidden = !ran; $("status").classList.toggle("bad", !!s.error && !k);
    $("status").textContent = s.running ? `Checking websites in ${where}. ${s.checked || 0} looked at, ${k} found.`
      : k ? `${k} ${k === 1 ? "business needs" : "businesses need"} website help in ${where}.`
      : s.error || `Nobody found in ${where} this time. Try another trade or a bigger city.`;
    $("covered").hidden = !k; $("more").hidden = !ran || s.running;
    if (s.all) $("all").href = s.all;
    $("go").textContent = s.running ? "Searching" : "Find businesses"; $("go").disabled = s.running;
  });
  $("find").addEventListener("submit", (e) => { e.preventDefault(); if (loc.value.trim()) editor.postMessage({ t: "find", loc: loc.value, trade: trade.value }); else loc.focus(); });
  editor.postMessage({ t: "ready" });
}

const page = (nonce) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'"><title>First Client</title><style nonce="${nonce}">${CSS}</style></head><body>
<h1>Find a business that needs a website</h1>
<form id="find"><label for="loc">City or ZIP</label><input id="loc" autocomplete="off" maxlength="120" placeholder="Dayton, OH" required>
<label for="trade">Trade</label><select id="trade">${Object.entries(TRADES).map(([id, [label]]) => `<option value="${id}">${label}</option>`).join("")}</select>
<button class="btn" id="go">Find businesses</button></form>
<p class="soft free">Searching is free. No account.</p>
<ol id="start"><li><span>Type a US city and pick a trade.</span></li><li><span>See who needs a website, what is wrong with theirs and what to charge.</span></li><li><span>Open one for its name, contacts, proof, a message to send and a build prompt.</span></li></ol>
<p id="status" role="status" hidden></p><p id="covered" class="soft" hidden>The first business you open is free and needs no email.</p>
<ul id="cards"></ul>
<div id="more" hidden><a class="btn two" id="all" href="https://firstclient.tensorust.com/?ch=openvsx">See this street on First Client</a><a class="btn two" href="command:firstClient.connect">Let your AI assistant search</a></div>
<script nonce="${nonce}">(${client})()</script></body></html>`;
module.exports = { page };
