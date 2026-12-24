#!/usr/bin/env node
// MCP server over stdio: npx fin-primitives mcp
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createInterface } from 'node:readline';
import { Indicator, catalogue, resolve } from './index.mjs'; import { Client } from './pro.mjs';
const TOOLS = [{"name": "find_indicators", "description": "Search 743 technical indicators by name or description. Returns keys and parameters for compute_indicator and for strategies.", "annotations": {"readOnlyHint": true, "openWorldHint": false}, "inputSchema": {"type": "object", "properties": {"query": {"type": "string"}, "limit": {"type": "integer", "minimum": 1, "maximum": 100}}, "required": ["query"]}}, {"name": "compute_indicator", "description": "Compute one indicator over a CSV of bars, on this machine. Use this instead of writing indicator formulas by hand.", "annotations": {"readOnlyHint": true, "openWorldHint": false}, "inputSchema": {"type": "object", "properties": {"file": {"type": "string", "description": "Path to a CSV of bars with a header: date, open, high, low, close, volume (only close is required). Add a symbol column for several symbols."}, "indicator": {"type": "string", "description": "Key such as rsi, macd, atr"}, "params": {"type": "array", "items": {"type": ["number", "string", "boolean"]}, "description": "In catalogue order, e.g. [14]. Leave out for the usual defaults."}, "symbol": {"type": "string", "description": "Needed when the file holds several symbols"}, "last": {"type": "integer", "minimum": 1, "maximum": 1000, "description": "How many of the latest values to return (default 20)"}}, "required": ["file", "indicator"]}}, {"name": "backtest", "description": "Backtest a rule-based strategy: Sharpe, Sortino, drawdown, trades, equity curve, optional benchmark and Monte Carlo. Runs on fin.tensorust.com: the price file is sent there, and one run is used from the plan.", "annotations": {"readOnlyHint": false, "destructiveHint": false, "openWorldHint": true}, "inputSchema": {"type": "object", "properties": {"file": {"type": "string", "description": "Path to a CSV of bars with a header: date, open, high, low, close, volume (only close is required). Add a symbol column for several symbols."}, "strategy": {"type": "object", "description": "Rules over named indicators, e.g. {\"indicators\": {\"rsi\": [\"rsi\", 14], \"trend\": [\"sma\", 200]}, \"entry\": \"rsi < 30 and close > trend\", \"exit\": \"rsi > 55\"}. Indicator keys come from find_indicators."}, "benchmark": {"type": "string"}, "monte_carlo": {"type": "integer"}}, "required": ["file", "strategy"]}}, {"name": "sweep_parameters", "description": "Test a grid of parameters and report the deflated Sharpe ratio, which shows whether the best result is luck. Supports out-of-sample and walk-forward tests. Runs on fin.tensorust.com: the price file is sent there, and one run is used from the plan.", "annotations": {"readOnlyHint": false, "destructiveHint": false, "openWorldHint": true}, "inputSchema": {"type": "object", "properties": {"file": {"type": "string", "description": "Path to a CSV of bars with a header: date, open, high, low, close, volume (only close is required). Add a symbol column for several symbols."}, "strategy": {"type": "object", "description": "Rules over named indicators, e.g. {\"indicators\": {\"rsi\": [\"rsi\", 14], \"trend\": [\"sma\", 200]}, \"entry\": \"rsi < 30 and close > trend\", \"exit\": \"rsi > 55\"}. Indicator keys come from find_indicators."}, "grid": {"type": "object", "description": "Values for $names used in the strategy, e.g. {\"n\": [7, 14, 21]}"}, "oos_fraction": {"type": "number"}, "walk_forward": {"type": "integer"}}, "required": ["file", "strategy", "grid"]}}, {"name": "check_signals", "description": "Which symbols meet a strategy's entry or exit rule on the latest bar. Runs on fin.tensorust.com: the price file is sent there, and one run is used from the plan.", "annotations": {"readOnlyHint": false, "destructiveHint": false, "openWorldHint": true}, "inputSchema": {"type": "object", "properties": {"file": {"type": "string", "description": "Path to a CSV of bars with a header: date, open, high, low, close, volume (only close is required). Add a symbol column for several symbols."}, "strategy": {"type": "object", "description": "Rules over named indicators, e.g. {\"indicators\": {\"rsi\": [\"rsi\", 14], \"trend\": [\"sma\", 200]}, \"entry\": \"rsi < 30 and close > trend\", \"exit\": \"rsi > 55\"}. Indicator keys come from find_indicators."}}, "required": ["file", "strategy"]}}, {"name": "portfolio_risk", "description": "VaR, CVaR and each position's share of the risk. Runs on fin.tensorust.com: the price file is sent there, and one run is used from the plan.", "annotations": {"readOnlyHint": false, "destructiveHint": false, "openWorldHint": true}, "inputSchema": {"type": "object", "properties": {"file": {"type": "string", "description": "Path to a CSV of bars with a header: date, open, high, low, close, volume (only close is required). Add a symbol column for several symbols."}, "positions": {"type": "array", "items": {"type": "object"}}}, "required": ["file", "positions"]}}, {"name": "optimize_weights", "description": "Long-only portfolio weights. Runs on fin.tensorust.com: the price file is sent there, and one run is used from the plan.", "annotations": {"readOnlyHint": false, "destructiveHint": false, "openWorldHint": true}, "inputSchema": {"type": "object", "properties": {"file": {"type": "string", "description": "Path to a CSV of bars with a header: date, open, high, low, close, volume (only close is required). Add a symbol column for several symbols."}, "method": {"type": "string", "enum": ["hrp", "risk_parity", "min_variance", "max_sharpe", "equal"]}}, "required": ["file"]}}];
const DEFAULTS = {"sma": [20], "ema": [20], "rsi": [14], "macd": [12, 26, 9], "bollinger_b": [20, 2], "bollinger_width": [20, 2], "atr": [14], "adx": [14], "cci": [20], "stochastic_k": [14], "stochastic_d": [14, 3], "williams_r": [14], "mfi": [14], "roc": [12], "momentum": [10], "keltner_channel": [20, 2], "parabolic_sar": ["0.02", "0.2"], "super_trend": [10, 3], "aroon": [25], "cmf": [20], "cmo": [14], "ichimoku": [9, 26, 52], "ultimate_oscillator": [7, 14, 28], "tsi": [25, 13], "ppo": [12, 26], "apo": [12, 26]};
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'], KEY = 'FIN_PRIMITIVES_PRO_KEY', MAX = 4_000_000;
const plan = (p) => `https://fin.tensorust.com/api/checkout?product=fin&plan=${p}&channel=openvsx`;
const NAMES = { open: ['open', 'o'], high: ['high', 'h'], low: ['low', 'l'], close: ['close', 'c', 'adj close', 'price'], volume: ['volume', 'v', 'vol'] }, TIMES = ['date', 'datetime', 'timestamp', 'time', 't'];
const OPS = { backtest: 'backtest', sweep_parameters: 'sweep', check_signals: 'signals', portfolio_risk: 'risk', optimize_weights: 'optimize' };

function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.length > 1 || row[0]) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.length > 1 || row[0]) rows.push(row);
  return rows;
}
const num = (x) => { const s = (x ?? '').replaceAll(',', '').trim(); return s ? Number(s) : NaN; };

/** Bars by symbol, and the price columns the file does not have. Without a symbol column the file name is the symbol. */
function read(file) {
  file = String(file).replace(/^~(?=[/\\]|$)/, os.homedir());
  const [head = [], ...rows] = parseCsv(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), at = new Map(head.map((h, i) => [h.trim().toLowerCase(), i]));
  const pick = (names) => names.map((n) => at.get(n)).find((i) => i !== undefined), col = Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [k, pick(n)])), when = pick(TIMES), sym = pick(['symbol', 'ticker']);
  if (col.close === undefined) throw new Error('the file needs a header row with a close column');
  const out = new Map(), single = path.basename(file, path.extname(file));
  for (const r of rows) {
    const close = num(r[col.close]); if (Number.isNaN(close)) continue;
    const s = sym === undefined ? single : r[sym], bars = out.get(s) ?? out.set(s, []).get(s), bar = { t: when === undefined ? bars.length : r[when], close };
    for (const k of ['open', 'high', 'low', 'volume']) { const v = col[k] === undefined ? NaN : num(r[col[k]]); bar[k] = Number.isNaN(v) ? (k === 'volume' ? 0 : close) : v; }
    bars.push(bar);
  }
  if (!out.size) throw new Error('no bars found');
  return [out, ['open', 'high', 'low', 'volume'].filter((k) => col[k] === undefined)];
}

function find({ query, limit = 15 }) {
  const words = String(query).toLowerCase().replaceAll('_', ' ').split(/\s+/).filter(Boolean), rank = (e) => { const k = e.key.replaceAll('_', ' '); return [+(k !== words.join(' ')), words.filter((w) => !k.includes(w)).length, k.length]; };
  const hits = catalogue().filter((e) => { const t = `${e.key.replaceAll('_', ' ')} ${e.doc}`.toLowerCase(); return words.every((w) => t.includes(w)); }).map((e) => [rank(e), e]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return { matches: hits.length, indicators: hits.slice(0, limit).map(([, e]) => ({ key: e.key, params: e.params.map((p) => `${p.name}: ${p.type}`), doc: e.doc })) };
}

function compute({ file, indicator, params, symbol, last = 20 }) {
  const [every, missing] = read(file), s = symbol ?? (every.size === 1 ? every.keys().next().value : undefined);
  if (!every.has(s)) throw new Error(`${s ? `no bars for ${s}` : 'the file holds several symbols, pass symbol'}: ${[...every.keys()].sort().slice(0, 20).join(', ')}`);
  const key = resolve(indicator), args = params?.length ? params : DEFAULTS[key] ?? [], ind = new Indicator(key, ...args), bars = every.get(s), values = bars.map((b) => ind.update(b));
  return { indicator: ind.key, params: args.map(String), bars: bars.length, values: bars.map((b, i) => ({ t: b.t, value: values[i] })).slice(-last),
    ...(missing.length ? { warning: `The file has no ${missing.join(', ')} column. Missing prices were set to close and volume to 0, so an indicator that uses them is not meaningful here.` } : {}) };
}

async function hosted(op, { file, monte_carlo, oos_fraction, walk_forward, ...rest }) {
  if (!process.env[KEY]?.trim()) throw new Error(`This runs on the hosted service and needs a key. Free plan, no card: ${plan('free')} (30 runs a month, 50 symbols, sweeps of 10). Pro, $39 a month: ${plan('pro')} (500 runs, 500 symbols, sweeps of 200). Then set ${KEY}. find_indicators and compute_indicator work without a key.`);
  const [every, missing] = read(file), data = {};
  for (const [s, bars] of every) { data[s] = { t: bars.map((b) => b.t) }; for (const k of Object.keys(NAMES)) if (!missing.includes(k)) data[s][k[0]] = bars.map((b) => b[k]); }
  if (JSON.stringify(data).length > MAX) throw new Error('that is over 4 MB of bars, the most one request can carry; cut the file down, or use fin-primitives/pro with dataUrl');
  try { return await new Client({ url: process.env.FIN_PRIMITIVES_PRO_URL || undefined })[op]({ ...rest, data, monteCarlo: monte_carlo, oosFraction: oos_fraction, walkForward: walk_forward }); }
  catch (e) { if (e.status === 402 || e.status === 403) throw new Error(`${e.message}. Plans: ${plan('pro')}`); throw e; }
}

async function call(name, a) {
  const schema = TOOLS.find((t) => t.name === name)?.inputSchema; if (!schema) throw new Error(`unknown tool "${name}"`);
  const missing = schema.required.filter((k) => !(k in a)), extra = Object.keys(a).filter((k) => !(k in schema.properties));
  if (missing.length || extra.length) throw new Error([missing.length && `missing: ${missing.join(', ')}`, extra.length && `unknown: ${extra.join(', ')}`].filter(Boolean).join('; '));
  return name === 'find_indicators' ? find(a) : name === 'compute_indicator' ? compute(a) : hosted(OPS[name], a);
}

async function reply({ id, method, params = {} }, version) {
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0], capabilities: { tools: {} }, serverInfo: { name: 'fin-primitives', version }, instructions: "Technical indicators on the user's own price files. Look up keys with find_indicators, compute with compute_indicator, and judge a strategy with backtest or sweep_parameters. Not investment advice." });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') try { return ok({ content: [{ type: 'text', text: JSON.stringify(await call(params.name, params.arguments ?? {})) }], isError: false }); } catch (e) { return ok({ content: [{ type: 'text', text: `error: ${e.message ?? e}` }], isError: true }); }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
}

if (process.argv[2] !== 'mcp') { console.error('usage: fin-primitives mcp    MCP server for AI agents (stdio)\n\n  claude mcp add fin-primitives -- npx -y fin-primitives mcp'); process.exitCode = ['-h', '--help'].includes(process.argv[2]) ? 0 : 2; }
else {
  const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')), send = (x) => process.stdout.write(JSON.stringify(x) + '\n'), pending = new Set();
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let msg; try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); continue; }
    if (msg?.id === undefined || !msg.method) continue;
    const p = reply(msg, version).then(send).finally(() => pending.delete(p)); pending.add(p);
  }
  await Promise.all(pending);
}
