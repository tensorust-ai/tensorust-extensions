const { test } = require('node:test'), assert = require('node:assert/strict'), { ctx } = require('./ctx.js'), { SanctionsScreening: N } = require('../nodes/SanctionsScreening/SanctionsScreening.node.js');
const rows = (...names) => names.map((name) => ({ json: { name, id: name.length } })), name = (j) => j.name;
const mcp = (r, isError) => ({ result: { isError, content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r) }] } });
test('free check: no key sent, fields kept, hint links to plans', async () => {
  const c = ctx(N, { operation: 'check', name }, rows('Hik', 'Acme'), { reply: (o) => { const n = o.body.params.arguments.name; return mcp({ name: n, matches: n === 'Hik' ? [{ list: 'A' }, { list: 'A' }] : [], lists_checked: ['A'], not_checked: ['OFAC'] }); } });
  const [out] = await c.run(); assert.deepEqual(out.map((o) => [o.json.id, o.json.screening.listed, o.json.screening.lists]), [[3, true, ['A']], [4, false, []]]);
  assert.ok(c.sent.every((s) => !s.keyed && s.url === 'https://feed.tensorust.com/mcp')); assert.match(c.hints[0].message, /checkout\?src=n8n-node/); assert.deepEqual(out[1].json.screening.not_checked, ['OFAC']);
});
test('free check: a broken or refused answer is an error, never "not listed"', async () => { for (const r of [mcp('busy', true), mcp('not json'), {}, { status: 500, body: '' }, mcp({ name: 'x' })]) await assert.rejects(ctx(N, { operation: 'check', name: 'Acme' }, undefined, { reply: () => r }).run()); });
test('full screen: batches of 100, matched by reference, missing answers fail', async () => {
  const items = rows(...Array.from({ length: 205 }, (_, i) => `Co ${i}`)), c = ctx(N, { operation: 'screen', name, country: 'de' }, items, { key: true, cont: true, reply: (o) => ({ release: 'r', results: o.body.entities.filter((e) => e.name !== 'Co 7').map((e) => ({ reference: e.reference, query: { name: e.name }, decision: 'clear', why: [], hits: [] })).reverse() }) });
  const [out] = await c.run(); assert.deepEqual(c.sent.map((s) => s.body.entities.length), [100, 100, 5]); assert.equal(c.sent[0].url, 'http://stand.in/v1/screen/batch'); assert.equal(c.sent[0].body.entities[0].country, 'DE');
  out.forEach((o, i) => { assert.equal(o.pairedItem.item, i); if (i === 7) assert.match(o.json.error, /not cleared/); else assert.equal(o.json.screening.query.name, `Co ${i}`); });
});
test('paid operations without a key ask for one and send nothing', async () => { for (const operation of ['screen', 'kyb', 'owners']) { const c = ctx(N, { operation, name: 'Acme', owners: {}, officers: {} }); await assert.rejects(c.run(), (e) => /key/.test(e.message) && /checkout/.test(e.description)); assert.equal(c.sent.length, 0); } });
test('kyb body, ownership query, ended plan, bad names', async () => {
  let c = ctx(N, { operation: 'kyb', name: 'Acme', country: 'GB', owners: { row: [{ name: 'Jane', type: 'person', pct: 60, country: '', dob: '' }, { name: 'Bo', type: 'person', pct: 0 }, { name: '' }] }, officers: { row: [{ name: 'Al', role: 'CEO' }] } }, undefined, { key: true, reply: () => ({ decision: 'clear' }) });
  assert.equal((await c.run())[0][0].json.screening.decision, 'clear'); assert.deepEqual(c.sent[0].body, { company: { name: 'Acme', country: 'GB' }, owners: [{ name: 'Jane', type: 'person', pct: 60 }, { name: 'Bo', type: 'person' }], officers: [{ name: 'Al', role: 'CEO' }] });
  c = ctx(N, { operation: 'owners', name: 'Acme', keep: false }, rows('q'), { key: true, reply: () => ({ entities: [] }) }); assert.deepEqual((await c.run())[0][0].json, { screening: { entities: [] } }); assert.deepEqual(c.sent[0].qs, { name: 'Acme' });
  await assert.rejects(ctx(N, { operation: 'owners', name: 'Acme' }, undefined, { key: true, reply: () => ({ status: 403, body: { error: 'That key expired' } }) }).run(), (e) => /expired/.test(e.message) && /checkout/.test(e.description));
  const [out] = await ctx(N, { operation: 'screen', name, country: '' }, rows('A', 'Good Co'), { key: true, cont: true, reply: () => ({ results: [{ reference: '1', decision: 'hit' }] }) }).run(); assert.match(out[0].json.error, /2 to 200/); assert.equal(out[1].json.screening.decision, 'hit');
});
