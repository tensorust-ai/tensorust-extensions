import { usd } from './core.mjs';
import { product } from './product.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const WHY = {
  break: ['You came back after a break', 'The cache had expired, so the conversation was billed again. Compact the conversation before a long break, or start a new session when you return.'],
  changed: ['Something early in the prompt changed', 'Turning tools, MCP servers or settings on or off in the middle of a session throws the cache away. Set them up before you start.'],
  model: ['You switched models in a session', 'Each model has its own cache. Switch when you start a session, not in the middle.'],
};

export function shareText(r) {
  const m = r.month;
  return `${product.tools.length > 1 ? 'My AI coding agents' : product.reads} used ${usd(m.usd)} of tokens in 30 days at API prices. ${usd(m.twice)} of that was the same text billed twice.\nCheck yours: ${product.url}`;
}

export function html(r, nonce) {
  const m = r.month;
  const head = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${product.title}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body{max-width:860px;margin:0 auto;padding:28px 24px 48px;font-size:13px;line-height:1.5;color:var(--vscode-foreground)}
h1{font-size:15px;font-weight:600;margin:0 0 20px}h2{font-size:13px;font-weight:600;margin:32px 0 8px}
p{margin:4px 0;max-width:66ch}.dim{color:var(--vscode-descriptionForeground)}
table{border-collapse:collapse;width:100%}td,th{text-align:right;padding:5px 0 5px 16px;border-bottom:1px solid var(--vscode-widget-border,rgba(128,128,128,.25));font-variant-numeric:tabular-nums}
td:first-child,th:first-child{text-align:left;padding-left:0;overflow-wrap:anywhere}th{font-weight:400;color:var(--vscode-descriptionForeground)}
.big td{font-size:22px;font-weight:600;padding-top:8px;padding-bottom:8px}.big td:first-child{font-size:13px;font-weight:400}
.twice{color:var(--vscode-editorWarning-foreground)}
svg{display:block;width:100%;height:96px}.bar{fill:var(--vscode-charts-blue)}.bar2{fill:var(--vscode-editorWarning-foreground)}
a{color:var(--vscode-textLink-foreground)}
</style></head><body><h1>${product.title}</h1>`;
  if (!m.requests) {
    return `${head}<p>No ${product.reads} sessions from the last 30 days were found on this computer.</p>
<p class="dim">Use it, then come back. If your logs are somewhere else, set ${product.logs}.</p></body></html>`;
  }
  const row = (name, x) => `<tr><td>${name}</td><td>${usd(x.usd)}</td><td class="twice">${usd(x.twice)}</td></tr>`;
  const rows = (o, n) => Object.entries(o).sort((a, b) => b[1].usd - a[1].usd).slice(0, n).map(([k, x]) => row(esc(k), x)).join('');
  const start = new Date(r.at); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 29);
  const days = Array.from({ length: 30 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return [d, r.days[d.getTime()] ?? { usd: 0, twice: 0 }]; });
  const top = Math.max(...days.map(([, x]) => x.usd), 0.01);
  const bars = days.map(([d, x], i) => {
    const h = (x.usd / top) * 92, t = (x.twice / top) * 92;
    return `<g><title>${d.toDateString()}: ${usd(x.usd)}, ${usd(x.twice)} paid twice</title><rect class="bar" x="${i * 10 + 1}" y="${96 - h}" width="8" height="${h}"/><rect class="bar2" x="${i * 10 + 1}" y="${96 - t}" width="8" height="${t}"/></g>`;
  }).join('');
  const why = Object.entries(m.why).sort((a, b) => b[1] - a[1]).map(([k, x]) => `<tr><td>${WHY[k][0]}<p class="dim">${WHY[k][1]}</p></td><td class="twice">${usd(x)}</td></tr>`).join('');
  const missing = Object.entries(r.unpriced);
  return `${head}
<table class="big"><tr><th></th><th>Used</th><th>Paid twice</th></tr>${row('Today', r.today)}${row('7 days', r.week)}${row('30 days', m)}</table>
<p class="dim">At API list prices. On a ${product.plans} plan you do not get this bill, but the same tokens eat your limits.</p>
<h2>Last 30 days</h2><svg viewBox="0 0 300 96" preserveAspectRatio="none" role="img" aria-label="Cost per day">${bars}</svg>
${why ? `<h2>Why you paid twice</h2><table>${why}</table>` : ''}
<h2>By model</h2><table><tr><th></th><th>Used</th><th>Paid twice</th></tr>${rows(m.models, 12)}</table>
<h2>By project</h2><table><tr><th></th><th>Used</th><th>Paid twice</th></tr>${rows(m.projects, 12)}</table>
${missing.length ? `<p class="dim">Not counted, no known price: ${missing.map(([k, n]) => `${esc(k)} (${n} requests)`).join(', ')}.</p>` : ''}
<h2>More</h2>
<p><a href="command:${product.id}.share">Copy my numbers to share</a></p>
<p><a href="https://crates.io/crates/llm-prices">Build apps on AI APIs? This lowers that bill by itself</a></p>
<p class="dim">Everything is worked out on this computer from token counts. Nothing is sent anywhere. Web search fees are not included.</p>
</body></html>`;
}
