// Turns the token counts that Claude Code, Codex and Muse Code keep on this computer into dollars.
// Reads counts, model names, times and folder names. Never keeps prompts or answers.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { lookupProvider, setUpgradeNotices } from 'llm-prices';

setUpgradeNotices(false);
export const DAY = 86_400_000;
const CHUNK = 4 << 20;
const MIN = 60_000;

/** Folders with session logs, and which tool wrote them. */
export function sources(env = process.env, home = os.homedir()) {
  const claude = (env.CLAUDE_CONFIG_DIR || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!claude.length) claude.push(path.join(home, '.claude'), path.join(home, '.config', 'claude'));
  const codex = env.CODEX_HOME || path.join(home, '.codex');
  return [
    ...claude.map((d) => ({ tool: 'claude', dir: path.join(d, 'projects') })),
    { tool: 'codex', dir: path.join(codex, 'sessions') },
    { tool: 'codex', dir: path.join(codex, 'archived_sessions') },
    { tool: 'muse', dir: path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'muse', 'sessions') },
  ];
}

function* walk(dir) {
  let items;
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const it of items) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) yield* walk(p);
    else if (it.name.endsWith('.jsonl')) yield p;
  }
}

/** Whole lines that hold one of `marks`, from byte `from`. Returns where the last whole line ended. */
export function readLines(file, from, marks, each) {
  const needles = marks.map((m) => Buffer.from(m));
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(CHUNK);
  let pos = from, done = from, parts = [];
  try {
    for (;;) {
      const n = fs.readSync(fd, buf, 0, CHUNK, pos);
      if (!n) break;
      pos += n;
      let start = 0;
      for (;;) {
        const end = buf.indexOf(10, start);
        if (end < 0 || end >= n) break;
        let line = buf.subarray(start, end);
        if (parts.length) { line = Buffer.concat([...parts, line]); parts = []; }
        if (needles.some((x) => line.includes(x))) each(line.toString('utf8'));
        start = end + 1;
        done = pos - n + start;
      }
      if (start < n) parts.push(Buffer.from(buf.subarray(start, n)));
    }
  } finally { fs.closeSync(fd); }
  return done;
}

const num = (x) => (Number.isFinite(x) && x > 0 ? x : 0);

// One request: t time, k id, m model, i input, a 5m writes, b 1h writes, r cache reads, o output,
// f fast, g geography, c conversation inside the file.
export function claudeLine(text, state) {
  let d; try { d = JSON.parse(text); } catch { return; }
  const u = d.message?.usage, m = d.message?.model;
  const t = Date.parse(d.timestamp);
  if (d.type !== 'assistant' || !u || !m || m === '<synthetic>' || !t) return;
  if (d.cwd) state.project = path.basename(String(d.cwd).replace(/\\/g, '/'));
  const w = num(u.cache_creation_input_tokens), b = num(u.cache_creation?.ephemeral_1h_input_tokens);
  const rec = {
    t, k: `${d.message.id}:${d.requestId ?? ''}`, m, i: num(u.input_tokens), a: Math.max(0, w - b), b,
    r: num(u.cache_read_input_tokens), o: num(u.output_tokens),
  };
  if (u.speed === 'fast') rec.f = 1;
  if (u.inference_geo === 'us') rec.g = 'us';
  if (d.isSidechain) rec.c = d.agentId || 'side';
  // An answer is written in several lines, each with the counts so far.
  const last = state.records.slice(-20).find((x) => x.k === rec.k);
  if (last) { last.o = Math.max(last.o, rec.o); return; }
  state.records.push(rec);
}

export function codexLine(text, state) {
  let d; try { d = JSON.parse(text); } catch { return; }
  const p = d.payload ?? {};
  if (d.type === 'session_meta' || d.type === 'turn_context') {
    if (p.cwd) state.project = path.basename(String(p.cwd).replace(/\\/g, '/'));
    if (p.model) state.model = p.model;
    return;
  }
  const u = p.info?.last_token_usage, all = p.info?.total_token_usage, t = Date.parse(d.timestamp);
  if (p.type !== 'token_count' || !u || !t || !state.model) return;
  // The same counts are written again when only the limits changed.
  const total = [all?.input_tokens, all?.output_tokens, u.input_tokens, u.output_tokens].join();
  if (total === state.total) return;
  state.total = total;
  const r = num(u.cached_input_tokens), w = num(u.cache_write_input_tokens);
  state.records.push({ t, k: `${t}:${total}`, m: state.model, i: Math.max(0, num(u.input_tokens) - r - w), w, r, o: num(u.output_tokens) });
}

export function museLine(text, state) {
  let d; try { d = JSON.parse(text); } catch { return; }
  if (d.payload_type === 'runtime.session.metadata') {
    const root = d.payload?.record?.workspace_root;
    if (root) state.project = path.basename(String(root).replace(/\\/g, '/'));
    return;
  }
  const e = d.payload?.event, u = e?.usage;
  if (e?.kind !== 'model_completed' || !u || !e.model) return;
  // Written in microseconds. Cached tokens are part of the input.
  const at = num(d.recorded_at), t = Math.floor(at > 1e14 ? at / 1000 : at > 1e11 ? at : at * 1000);
  if (!t) return;
  const all = num(u.input_tokens), r = Math.min(all, num(u.cache_read_tokens ?? u.cached_tokens));
  const w = Math.min(all - r, num(u.cache_write_tokens));
  const k = `${d.stream?.id ?? ''}:${d.sequence ?? t}`;
  if (state.records.slice(-20).some((x) => x.k === k)) return;
  state.records.push({ t, k, m: e.model, i: all - r - w, w, r, o: num(u.output_tokens) });
}

const READ = {
  claude: [['"output_tokens"'], claudeLine],
  codex: [['"token_count"', '"turn_context"', '"session_meta"'], codexLine],
  muse: [['"model_completed"', '"runtime.session.metadata"'], museLine],
};

/** Bring `saved` (what an earlier scan returned) up to date. Only new bytes are read. */
export function scan(saved = {}, { now = Date.now(), days = 31, from = sources() } = {}) {
  const old = now - days * DAY, next = {};
  for (const { tool, dir } of from) {
    for (const file of walk(dir)) {
      let st; try { st = fs.statSync(file); } catch { continue; }
      if (st.mtimeMs < old) continue;
      let s = saved[file];
      if (!s || st.size < s.size) s = { tool, size: 0, records: [] };
      if (st.size > s.size) {
        const [marks, each] = READ[tool];
        try { s.size = readLines(file, s.size, marks, (line) => each(line, s)); } catch { /* being written, next time */ }
      }
      // One older request stays, to compare the first one inside the window with.
      const first = s.records.findIndex((x) => x.t >= old);
      if (first > 1) s.records.splice(0, first - 1);
      next[file] = s;
    }
  }
  return next;
}

const PROVIDER = { claude: 'anthropic', codex: 'openai', muse: 'openrouter' };
// Meta's price for the models that let it train on your code. Not in the price table.
const CONTRIBUTOR = { costUsage: (u) => ({ total: (u.input * 0.1 + u.cache_read * 0.002 + u.output * 0.2) / 1e6 }) };
const prices = new Map();
function priceOf(tool, r) {
  const id = `${tool}|${r.m}|${r.f ?? ''}|${r.g ?? ''}`;
  if (!prices.has(id)) {
    let p = tool === 'muse' && /-contributor$/.test(r.m) ? CONTRIBUTOR
      : lookupProvider(PROVIDER[tool] ?? tool, tool === 'muse' ? `meta/${r.m}` : r.m.replace(/\[1m\]$/, ''));
    if (p && r.f) p = p.tier('fast');
    if (p && r.g) p = p.withInferenceGeo(r.g);
    prices.set(id, p ?? null);
  }
  return prices.get(id);
}

/** USD of one request at list price, or null when a price is not known. */
export function cost(tool, r) {
  const p = priceOf(tool, r);
  if (!p) return null;
  if (tool === 'claude') return p.costUsage({ input: r.i, cache_write_5m: r.a, cache_write_1h: r.b, cache_read: r.r, output: r.o })?.total ?? null;
  const listed = p.cache_write?.['30m'] != null;
  return p.costUsage({ input: r.i + (listed ? 0 : r.w), cache_write_30m: listed ? r.w : 0, cache_read: r.r, output: r.o })?.total ?? null;
}

/** Tokens the last request had cached that this one paid for in full again, and why. */
export function paidTwice(tool, prev, r) {
  if (!prev) return null;
  const size = (x) => x.i + (x.a ?? 0) + (x.b ?? 0) + (x.w ?? 0) + x.r;
  if (size(r) < size(prev) * 0.7) return null; // compacted or cleared: a new, shorter text
  const claude = tool === 'claude';
  const held = claude ? prev.a + prev.b + prev.r : size(prev);
  const fresh = claude ? r.a + r.b : r.i + r.w;
  const tokens = Math.min(held - r.r, fresh);
  if (tokens < 2048) return null; // rounding, and starts too short to matter
  // OpenAI's is 30 minutes. Meta names none, so half an hour away counts as a break there too.
  const life = claude ? (prev.b || prev.life ? 60 : 5) : 30;
  const why = prev.m !== r.m ? 'model' : r.t - prev.t > life * MIN ? 'break' : 'changed';
  // What the same tokens would have cost as a cache read.
  const cheap = { ...r, r: r.r + tokens };
  let left = tokens;
  for (const f of claude ? ['b', 'a'] : ['w', 'i']) { const n = Math.min(left, cheap[f]); cheap[f] -= n; left -= n; }
  const [full, less] = [cost(tool, r), cost(tool, cheap)];
  return full == null || less == null || full <= less ? null : { usd: full - less, tokens, why };
}

const dayOf = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const blank = () => ({ usd: 0, twice: 0, requests: 0, tokens: 0 });

/** Totals for today, 7 days and 30 days. */
export function report(files, now = Date.now()) {
  const today = dayOf(now);
  const back = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return d.getTime(); };
  const spans = { today, week: back(6), month: back(29) };
  const out = { at: now, days: {}, unpriced: {} };
  for (const s of Object.keys(spans)) out[s] = { ...blank(), models: {}, projects: {}, why: {} };
  const seen = new Set();
  const list = Object.values(files).filter((f) => f.records.length).sort((x, y) => x.records[0].t - y.records[0].t);
  for (const { tool, records, project } of list) {
    const last = {};
    for (const r of records) {
      const chain = r.c ?? '', prev = last[chain];
      if (prev?.b || prev?.life) r.life = 1;
      last[chain] = r;
      // A resumed session copies the old requests into its new file.
      if (seen.has(r.k)) continue;
      seen.add(r.k);
      if (r.t < spans.month) continue;
      const usd = cost(tool, r);
      if (usd == null) { out.unpriced[r.m] = (out.unpriced[r.m] ?? 0) + 1; continue; }
      const again = paidTwice(tool, prev, r);
      const tokens = r.i + (r.a ?? 0) + (r.b ?? 0) + (r.w ?? 0) + r.r + r.o;
      const add = (x) => { x.usd += usd; x.twice += again?.usd ?? 0; x.requests++; x.tokens += tokens; };
      add((out.days[dayOf(r.t)] ??= blank()));
      for (const [name, start] of Object.entries(spans)) {
        if (r.t < start) continue;
        const s = out[name];
        add(s);
        add((s.models[r.m] ??= blank()));
        add((s.projects[project ?? 'unknown'] ??= blank()));
        if (again) s.why[again.why] = (s.why[again.why] ?? 0) + again.usd;
      }
    }
  }
  return out;
}

export const usd = (x) => (x >= 1000 ? `$${Math.round(x).toLocaleString('en-US')}` : `$${x.toFixed(2)}`);

/** The last 30 days in which `tool` was used, however long ago that was. */
export function lastMonth(tool, { from = sources(), now = Date.now() } = {}) {
  const mine = from.filter((s) => s.tool === tool);
  let newest = 0;
  for (const { dir } of mine) for (const f of walk(dir)) try { newest = Math.max(newest, fs.statSync(f).mtimeMs); } catch { /* gone */ }
  if (!newest) return null;
  const files = scan({}, { now: newest, from: mine });
  const end = Object.values(files).reduce((n, f) => f.records.reduce((m, r) => Math.max(m, r.t), n), 0);
  return end ? { files, end: Math.min(end, now) } : null;
}

const ELSEWHERE = [
  ['openai', 'gpt-6.2-sol', 'GPT-6.2 Sol'], ['openrouter', 'meta/muse-wonder', 'Muse Wonder'], ['google', 'gemini-4-hydrogen', 'Gemini Hydrogen'],
  ['deepseek', 'deepseek-v4-pro', 'DeepSeek V4 Pro'], ['xai', 'grok-4.7', 'Grok 4.7'], ['anthropic', 'claude-sonnet-5-6', 'Claude Sonnet 5.6'],
];

/** The same token counts at other models' list prices, cheapest first. */
export function elsewhere(files, end) {
  const d = new Date(dayOf(end)); d.setDate(d.getDate() - 29);
  const start = d.getTime(), seen = new Set();
  const found = ELSEWHERE.map(([provider, model, name]) => ({ name, model, price: lookupProvider(provider, model), usd: 0 })).filter((x) => x.price);
  for (const { tool, records } of Object.values(files)) for (const r of records) {
    if (seen.has(r.k) || r.t < start || cost(tool, r) == null) continue;
    seen.add(r.k);
    const usage = { input: r.i + (r.a ?? 0) + (r.b ?? 0) + (r.w ?? 0), cache_read: r.r, output: r.o };
    for (const x of found) x.usd += x.price.costUsage(usage)?.total ?? 0;
  }
  return found.map(({ name, model, usd }) => ({ name, model, usd })).sort((a, b) => a.usd - b.usd);
}
