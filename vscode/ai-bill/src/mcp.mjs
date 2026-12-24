// MCP server over stdio: the coding agent itself can answer "what did this cost me?".
import { createInterface } from 'node:readline';
import { lookup, lookupProvider } from 'llm-prices';
import { DAY, cost, elsewhere, lastMonth, report, scan, sources } from './core.mjs';

const CHANNEL = typeof __CHANNEL__ === 'undefined' ? 'ai-bill-mcp' : __CHANNEL__;
const VERSION = typeof __VERSION__ === 'undefined' ? '0.0.0' : __VERSION__;
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const CHECKOUT = `https://prices.tensorust.com/checkout?plan=pro&channel=${CHANNEL}`;
const API = () => (process.env.LLM_PRICES_URL || 'https://prices.tensorust.com').replace(/\/+$/, '');
const NAMES = { claude: 'Claude Code', codex: 'Codex', muse: 'Muse Code' };
const PLAN_NOTE = 'API list prices. A Pro, Max or ChatGPT plan is not billed this way, but the same tokens use up its limits.';
const WHY = { break: 'the cache expired during a break', changed: 'the start of the prompt changed', model: 'the model was switched' };
const round = (x) => Math.round(x * 1e4) / 1e4;

const local = { readOnlyHint: true, openWorldHint: false }, hosted = { readOnlyHint: true, openWorldHint: true };
const TOOL = { type: 'string', enum: Object.keys(NAMES), description: 'Leave out for all of them together.' };
const count = { type: 'number', minimum: 0 };
const ROW = { type: 'object', properties: { model: { type: 'string' }, provider: { type: 'string' }, uncached_input_tokens: count, cached_input_tokens: count, cache_write_tokens: count, cache_write_1h_tokens: count, output_tokens: count, requests: count }, required: ['model'] };
export const TOOLS = [
  { name: 'my_ai_cost', annotations: local, description: "What the user's Claude Code, Codex and Muse Code sessions cost: total, by model, by project, and how much was the same text paid for twice, with the reason. Read from session logs on this computer. Use it for questions such as \"what did I spend today?\"", inputSchema: { type: 'object', properties: { period: { type: 'string', enum: ['today', 'week', 'month'], description: 'today, the last 7 days or the last 30 days (default today)' }, tool: TOOL } } },
  { name: 'my_tokens_elsewhere', annotations: local, description: 'What the same coding-agent tokens would cost at other models\' list prices, over the last 30 days of use. Read from logs on this computer.', inputSchema: { type: 'object', properties: { tool: { ...TOOL, description: 'Default claude' } } } },
  { name: 'compare_model_prices', annotations: local, description: 'Price a workload on several AI models at list price. Use it instead of remembering prices.', inputSchema: { type: 'object', properties: { models: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 20, description: 'Model ids such as gpt-4o-mini, or provider/model' }, input_tokens: count, output_tokens: count, cached_input_tokens: count, requests: { type: 'number', minimum: 1, description: 'Requests of this size (default 1)' } }, required: ['models', 'input_tokens', 'output_tokens'] } },
  { name: 'lower_my_bill', annotations: hosted, description: 'Finds the cheapest model mix for real usage, with the monthly saving in dollars, at prices refreshed every hour. Pass usage rows from an app, or leave usage out to take the last 30 days of coding sessions. Sends model names and token counts to prices.tensorust.com, never prompts or project names. Needs LLM Prices Pro.', inputSchema: { type: 'object', properties: { usage: { type: 'array', items: ROW, minItems: 1 }, tool: TOOL } } },
  { name: 'price_history', annotations: hosted, description: "Every price a model has had since tracking began. Needs LLM Prices Pro.", inputSchema: { type: 'object', properties: { provider: { type: 'string' }, model: { type: 'string' } }, required: ['provider', 'model'] } },
];

const top = (o) => Object.entries(o).sort((a, b) => b[1].usd - a[1].usd).slice(0, 10).map(([name, x]) => ({ name, usd: round(x.usd), paid_twice_usd: round(x.twice), requests: x.requests }));
// A short period only needs the files that changed in it. Each length keeps its own scan.
const DAYS = { today: 2, week: 8, month: 31 }, saved = {};
function sessions(tool, period = 'month') {
  const from = sources();
  saved[period] = scan(saved[period], { from, days: DAYS[period] });
  return Object.fromEntries(Object.entries(saved[period]).filter(([, f]) => !tool || f.tool === tool));
}

function myCost({ period = 'today', tool }) {
  const r = report(sessions(tool, period)), s = r[period];
  return { period, tools: tool ? NAMES[tool] : 'Claude Code, Codex and Muse Code', total_usd: round(s.usd), requests: s.requests, tokens: s.tokens,
    paid_twice_usd: round(s.twice), paid_twice_because: Object.entries(s.why).sort((a, b) => b[1] - a[1]).map(([k, x]) => ({ reason: WHY[k], usd: round(x) })),
    by_model: top(s.models), by_project: top(s.projects), ...(Object.keys(r.unpriced).length ? { left_out_no_known_price: r.unpriced } : {}), note: PLAN_NOTE };
}

function myElsewhere({ tool = 'claude' }) {
  const found = lastMonth(tool);
  if (!found) throw new Error(`no ${NAMES[tool]} sessions on this computer`);
  return { tool: NAMES[tool], actual_usd: round(report(found.files, found.end).month.usd), same_tokens: elsewhere(found.files, found.end).map((x) => ({ model: x.name, usd: round(x.usd) })), note: `${PLAN_NOTE} Other models count and use tokens differently, so read these as a guide.` };
}

function find(id) {
  const direct = lookup(id);
  if (direct) return direct;
  const at = id.indexOf('/');
  return at > 0 ? lookupProvider(id.slice(0, at), id.slice(at + 1)) : undefined;
}

function compare({ models, input_tokens, output_tokens, cached_input_tokens = 0, requests = 1 }) {
  if (cached_input_tokens > input_tokens) throw new Error('cached_input_tokens is part of input_tokens, so it cannot be larger');
  const rows = models.map((id) => {
    const p = find(id), usd = p?.costUsage({ input: input_tokens - cached_input_tokens, cache_read: cached_input_tokens, output: output_tokens })?.total;
    return usd == null ? { model: id, usd: null, note: p ? 'no list price for this usage' : 'unknown model' } : { model: id, provider: p.provider, usd: Number((usd * requests).toPrecision(6)) };
  });
  return { requests, results: rows.sort((a, b) => (a.usd ?? Infinity) - (b.usd ?? Infinity)), note: `List prices bundled with this version. Prices refreshed every hour, price history and a cheapest-mix plan: ${CHECKOUT}` };
}

/** Token counts by model over the last 30 days. Nothing else leaves the computer. */
export function usageRows(files, now = Date.now()) {
  const rows = {}, seen = new Set(), start = now - 30 * DAY;
  for (const { tool, records } of Object.values(files)) for (const r of records) {
    if (seen.has(r.k) || r.t < start || cost(tool, r) == null) continue;
    seen.add(r.k);
    const x = (rows[`${tool}|${r.m}`] ??= { model: tool === 'muse' ? `meta/${r.m}` : r.m.replace(/\[1m\]$/, ''), provider: { claude: 'anthropic', codex: 'openai', muse: 'openrouter' }[tool], uncached_input_tokens: 0, cached_input_tokens: 0, cache_write_tokens: 0, cache_write_1h_tokens: 0, output_tokens: 0, requests: 0 });
    x.uncached_input_tokens += r.i; x.cached_input_tokens += r.r; x.cache_write_tokens += (r.a ?? 0) + (r.w ?? 0); x.cache_write_1h_tokens += r.b ?? 0; x.output_tokens += r.o; x.requests++;
  }
  return Object.values(rows);
}

async function pro(method, path, body) {
  const key = process.env.LLM_PRICES_KEY?.trim();
  if (!key) throw new Error(`This needs LLM Prices Pro, $39 a month: ${CHECKOUT} Then set LLM_PRICES_KEY. my_ai_cost, my_tokens_elsewhere and compare_model_prices work without it.`);
  const r = await fetch(API() + path, { method, signal: AbortSignal.timeout(60_000), headers: { authorization: `Bearer ${key}`, accept: 'application/json', 'user-agent': CHANNEL, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const text = await r.text(); let out; try { out = JSON.parse(text); } catch { /* not JSON */ }
  if (r.ok && out) return out;
  const said = String(out?.error ?? `HTTP ${r.status}`).slice(0, 300);
  throw new Error([401, 402, 403].includes(r.status) ? `${said}. Plans: ${CHECKOUT}` : said);
}

async function lower({ usage, tool }) {
  if (!process.env.LLM_PRICES_KEY?.trim()) return pro();
  const rows = usage ?? usageRows(sessions(tool));
  if (!rows.length) throw new Error('no coding sessions in the last 30 days, so pass usage rows');
  return pro('POST', '/v1/optimize', { usage: rows, ...(usage ? {} : { period_days: 30 }) });
}

const RUN = { my_ai_cost: myCost, my_tokens_elsewhere: myElsewhere, compare_model_prices: compare, lower_my_bill: lower, price_history: ({ provider, model }) => pro('GET', `/v1/history/${encodeURIComponent(provider)}/${encodeURIComponent(model)}`) };
async function call(name, a = {}) {
  const schema = TOOLS.find((t) => t.name === name)?.inputSchema;
  if (!schema) throw new Error(`unknown tool "${name}"`);
  for (const k of schema.required ?? []) if (!(k in a)) throw new Error(`missing: ${k}`);
  for (const [k, v] of Object.entries(a)) {
    const p = schema.properties[k];
    if (!p) throw new Error(`unknown: ${k}`);
    if (p.enum && !p.enum.includes(v)) throw new Error(`${k} is one of: ${p.enum.join(', ')}`);
    if (p.type === 'number' && !(typeof v === 'number' && v >= p.minimum)) throw new Error(`${k} must be a number from ${p.minimum}`);
    if (p.type === 'array' && !Array.isArray(v)) throw new Error(`${k} must be a list`);
  }
  return RUN[name](a);
}

async function reply({ id, method, params = {} }) {
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0], capabilities: { tools: {} }, serverInfo: { name: 'ai-coding-cost', version: VERSION }, instructions: "Answers what the user's AI coding sessions cost and what models cost. Say that amounts are API list prices." });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') try { return ok({ content: [{ type: 'text', text: JSON.stringify(await call(params.name, params.arguments)) }], isError: false }); } catch (e) { return ok({ content: [{ type: 'text', text: `error: ${e.message}` }], isError: true }); }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
}

export async function serve() {
  const send = (x) => process.stdout.write(JSON.stringify(x) + '\n'), pending = new Set();
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let msg; try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); continue; }
    if (msg?.id === undefined || !msg.method) continue;
    const p = reply(msg).then(send).finally(() => pending.delete(p)); pending.add(p);
  }
  await Promise.all(pending);
}
