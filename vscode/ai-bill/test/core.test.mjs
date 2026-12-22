import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { elsewhere, lastMonth, report, scan } from '../dist-test/core.mjs';
import { html, shareText } from '../dist-test/view.mjs';
import { receipt } from '../dist-test/receipt.mjs';

const NOW = Date.now(), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const claude = (id, ago, [i, a, b, r, o], model = 'claude-opus-5-6', extra = {}) => JSON.stringify({
  type: 'assistant', timestamp: new Date(NOW - ago * 60_000).toISOString(), cwd: 'C:\\work\\<shop>', requestId: `r${id}`, ...extra,
  message: { id, model, content: [{ type: 'text', text: 'SECRET' }], usage: { input_tokens: i, cache_creation_input_tokens: a + b, cache_creation: { ephemeral_5m_input_tokens: a, ephemeral_1h_input_tokens: b }, cache_read_input_tokens: r, output_tokens: o } },
});
function setup(files, tool = 'claude') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-bill-'));
  for (const [name, lines] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), lines.join('\n') + '\n');
  return { dir, from: [{ tool, dir }] };
}

// Opus 5.6: $4 in, $20 out, $5 for 5-minute writes, $8 for 1-hour writes, per 1M tokens.
test('a break longer than the cache life is billed twice, and lines of one answer count once', () => {
  const lines = [claude('a', 30, [0, 100_000, 0, 0, 10]), claude('a', 30, [0, 100_000, 0, 0, 1000]), claude('b', 10, [0, 101_000, 0, 0, 1000])];
  const { from } = setup({ 'one.jsonl': lines, 'resumed.jsonl': lines });
  const m = report(scan({}, { now: NOW, from }), NOW).month;
  assert.equal(m.requests, 2);
  near(m.usd, 0.52 + 0.525);
  const read = m.twice; // 100,000 tokens at the write price less the read price
  assert.ok(read > 0.4 && read < 0.5, String(read));
  assert.deepEqual(Object.keys(m.why), ['break']);
});

test('reads, compaction and new sessions are not waste, a model switch is', () => {
  const go = (...lines) => report(scan({}, { now: NOW, from: setup({ 'x.jsonl': lines }).from }), NOW).month;
  assert.equal(go(claude('a', 3, [0, 50_000, 0, 0, 1]), claude('b', 2, [0, 900, 0, 50_000, 1])).twice, 0);
  assert.equal(go(claude('a', 3, [0, 50_000, 0, 0, 1]), claude('b', 2, [0, 9_000, 0, 0, 1])).twice, 0);
  assert.deepEqual(Object.keys(go(claude('a', 3, [0, 50_000, 0, 0, 1]), claude('b', 2, [0, 51_000, 0, 0, 1], 'claude-sonnet-5-6')).why), ['model']);
  // One hour of cache life, so 30 minutes is no break: something else changed.
  assert.deepEqual(Object.keys(go(claude('a', 33, [0, 0, 50_000, 0, 1]), claude('b', 2, [0, 0, 51_000, 0, 1])).why), ['changed']);
  // Subagents have their own conversation.
  assert.equal(go(claude('a', 3, [0, 50_000, 0, 0, 1]), claude('b', 2, [0, 60_000, 0, 0, 1], 'claude-opus-5-6', { isSidechain: true })).twice, 0);
});

test('only new lines are read, and a half written line waits', () => {
  const { dir, from } = setup({ 'x.jsonl': [claude('a', 3, [1000, 0, 0, 0, 1])] });
  const file = path.join(dir, 'x.jsonl');
  let files = scan({}, { now: NOW, from });
  const line = claude('b', 2, [1000, 0, 0, 0, 1]);
  fs.appendFileSync(file, line.slice(0, 80));
  files = scan(JSON.parse(JSON.stringify(files)), { now: NOW, from });
  assert.equal(files[file].records.length, 1);
  fs.appendFileSync(file, `${line.slice(80)}\n`);
  files = scan(files, { now: NOW, from });
  assert.equal(files[file].records.length, 2);
  assert.ok(!JSON.stringify(files).includes('SECRET'));
});

test('codex counts each request once and leaves unknown prices out', () => {
  const at = (n) => new Date(NOW - n * 60_000).toISOString();
  const count = (n, i, c, o, sum) => JSON.stringify({ type: 'event_msg', timestamp: at(n), payload: { type: 'token_count', info: { last_token_usage: { input_tokens: i, cached_input_tokens: c, output_tokens: o }, total_token_usage: { input_tokens: sum, output_tokens: o } } } });
  const turn = (model) => JSON.stringify({ type: 'turn_context', timestamp: at(9), payload: { model, cwd: '/home/me/app' } });
  // gpt-5.4-mini: $0.75 in, $0.075 cached, $4.50 out.
  const { from } = setup({ 'x.jsonl': [turn('gpt-5.4-mini'), count(3, 10_000, 0, 100, 1), count(3, 10_000, 0, 100, 1), count(2, 11_000, 10_000, 100, 2), turn('made-up'), count(1, 5, 0, 5, 3)] }, 'codex');
  const r = report(scan({}, { now: NOW, from }), NOW);
  assert.equal(r.month.requests, 2);
  near(r.month.usd, 0.0075 + 0.00045 + 0.00075 + 0.00075 + 0.00045);
  assert.equal(r.month.twice, 0);
  assert.deepEqual(r.unpriced, { 'made-up': 1 });
});

test('the page escapes names and the shared text has none', () => {
  const { from } = setup({ 'x.jsonl': [claude('a', 3, [1000, 0, 0, 0, 1])] });
  const r = report(scan({}, { now: NOW, from }), NOW), page = html(r, 'n');
  assert.ok(page.includes('&#60;shop&#62;') && !page.includes('<shop>'));
  assert.ok(!shareText(r).includes('shop'));
  assert.ok(html(report({}, NOW), 'n').includes('No Claude Code, Codex and Muse Code sessions'));
});

// Field names from Muse Code 1.x session files. Muse Spark 1.3: $1.25 in, $0.15 cached, $4.25 out.
const muse = (seq, ago, usage, model = 'muse-spark-1.3') => JSON.stringify({ schema_version: 1, stream: { kind: 'session', id: 's1' }, sequence: seq, recorded_at: (NOW - ago * 60_000) * 1000, record_type: 'event', payload_type: 'runtime.session', payload: { kind: 'run', event: { kind: 'model_completed', model, usage, duration_ms: 5 } } });

test('muse code: cached tokens are part of the input, replays count once, contributor models have their own price', () => {
  const meta = JSON.stringify({ sequence: 1, payload_type: 'runtime.session.metadata', payload: { record: { workspace_root: '/home/me/game' } } });
  const child = JSON.stringify({ sequence: 9, payload_type: 'runtime.session', payload: { event: { kind: 'workflow_child_lifecycle', status: 'model_completed', usage: { input_tokens: 9e6 } } } });
  const a = muse(2, 90, { input_tokens: 100_000, output_tokens: 1000, cached_tokens: 20_000, reasoning_tokens: 900 });
  const b = muse(3, 10, { input_tokens: 101_000, output_tokens: 0, cached_tokens: 0, cache_read_tokens: 0 });
  const c = muse(4, 9, { input_tokens: 101_000, output_tokens: 1000, cache_read_tokens: 100_000 }, 'muse-spark-1.3-contributor');
  const { from } = setup({ 'session.jsonl': [meta, a, a, child, b, c] }, 'muse');
  const m = report(scan({}, { now: NOW, from }), NOW).month;
  assert.equal(m.requests, 3);
  near(m.models['muse-spark-1.3'].usd, (80_000 * 1.25 + 20_000 * 0.15 + 1000 * 4.25 + 101_000 * 1.25) / 1e6);
  near(m.models['muse-spark-1.3-contributor'].usd, (1000 * 0.1 + 100_000 * 0.002 + 1000 * 0.2) / 1e6);
  near(m.twice, (100_000 * (1.25 - 0.15)) / 1e6);
  assert.deepEqual([Object.keys(m.why), Object.keys(m.projects)], [['break'], ['game']]);
});

test('the receipt covers the last 30 days of use, even when that was long ago', () => {
  const ago = 200 * 24 * 60, { dir, from } = setup({ 'x.jsonl': [claude('a', ago + 60, [0, 100_000, 0, 0, 1000]), claude('b', ago, [0, 101_000, 0, 0, 1000])] });
  const then = new Date(NOW - ago * 60_000);
  fs.utimesSync(path.join(dir, 'x.jsonl'), then, then);
  const found = lastMonth('claude', { from, now: NOW });
  near(report(found.files, found.end).month.usd, 0.52 + 0.525);
  const sonnet = elsewhere(found.files, found.end).find((x) => x.name === 'Claude Sonnet 5.6');
  near(sonnet.usd, (201_000 * 2 + 2000 * 10) / 1e6);
  const text = receipt('claude', { from, now: NOW }).join('\n');
  assert.match(text, /PAID TWICE +\$0\.4/);
  assert.ok(text.split('\n').every((l) => l.length <= 42) && !text.includes('shop'));
  assert.equal(receipt('claude', { from: [], now: NOW }), null);
});
