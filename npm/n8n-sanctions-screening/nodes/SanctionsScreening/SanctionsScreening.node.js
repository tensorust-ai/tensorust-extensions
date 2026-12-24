'use strict';
const { NodeApiError, NodeConnectionTypes, NodeOperationError } = require('n8n-workflow');
const CREDENTIAL = 'sanctionsScreeningApi', SITE = 'https://feed.tensorust.com', BUY = 'https://tensorust.com/restricted-parties/checkout?src=n8n-node', BATCH = 100;
const link = (text) => `<a href="${BUY}" target="_blank">${text}</a>`;
const show = (...operation) => ({ show: { operation } });

async function call(ctx, i, { free, ...req }) {
  const options = { json: true, returnFullResponse: true, ignoreHttpStatusErrors: true, ...req, url: SITE + req.url, headers: { Accept: 'application/json, text/event-stream', 'User-Agent': 'n8n-nodes-sanctions-screening' } };
  let r;
  if (free) r = await ctx.helpers.httpRequest(options);
  else {
    if (!ctx.getNode().credentials?.[CREDENTIAL]) throw new NodeOperationError(ctx.getNode(), 'This needs a screening key', { itemIndex: i, description: `${link('Get a key')}, then add it to this node as a credential. "Check a Name" works without one.` });
    const { baseUrl } = await ctx.getCredentials(CREDENTIAL, i);
    if (baseUrl) options.url = String(baseUrl).replace(/\/+$/, '') + req.url;
    r = await ctx.helpers.httpRequestWithAuthentication.call(ctx, CREDENTIAL, options);
  }
  const body = r.body && typeof r.body === 'object' ? r.body : {};
  if (r.statusCode >= 200 && r.statusCode < 300 && !body.error) return body;
  const why = String(body.error?.message ?? body.error ?? `HTTP ${r.statusCode}`);
  throw new NodeApiError(ctx.getNode(), { error: why }, { message: why, httpCode: String(r.statusCode), itemIndex: i, description: [401, 402, 403].includes(r.statusCode) ? link('Plans and keys') : undefined });
}

const nameAt = (ctx, i) => {
  const name = String(ctx.getNodeParameter('name', i) ?? '').trim();
  if (name.length < 2 || name.length > 200) throw new NodeOperationError(ctx.getNode(), 'The name must have 2 to 200 characters', { itemIndex: i });
  return name;
};

async function check(ctx, i) {
  const reply = await call(ctx, i, { free: true, method: 'POST', url: '/mcp', body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_name', arguments: { name: nameAt(ctx, i) } } } });
  const text = reply.result?.content?.[0]?.text ?? '';
  let r;
  try { r = JSON.parse(text); } catch { /* reported below */ }
  if (!r || reply.result.isError || !Array.isArray(r.matches)) throw new NodeApiError(ctx.getNode(), { error: text || 'no answer' }, { message: text || 'The screening service gave no answer', itemIndex: i });
  return { name: r.name, listed: r.matches.length > 0, lists: [...new Set(r.matches.map((m) => m.list))], matches: r.matches, lists_checked: r.lists_checked, not_checked: r.not_checked };
}

async function screenAll(ctx, items, put, fail) {
  const rows = [];
  for (let i = 0; i < items.length; i++) {
    try {
      const country = String(ctx.getNodeParameter('country', i, '') ?? '').trim().toUpperCase();
      if (country && !/^[A-Z]{2}$/.test(country)) throw new NodeOperationError(ctx.getNode(), 'Country must be a two-letter code such as DE', { itemIndex: i });
      rows.push({ i, entity: { name: nameAt(ctx, i), reference: String(i), ...(country ? { country } : {}) } });
    } catch (e) { fail(i, e); }
  }
  for (let at = 0; at < rows.length; at += BATCH) {
    const part = rows.slice(at, at + BATCH);
    try {
      const reply = await call(ctx, part[0].i, { method: 'POST', url: '/v1/screen/batch', body: { entities: part.map((r) => r.entity) } });
      const results = Array.isArray(reply.results) ? reply.results : [];
      const by = new Map(results.map((r) => [String(r.reference), r]));
      for (const { i } of part) {
        const r = by.get(String(i));
        if (r) put(i, { ...r, reference: undefined, release: reply.release });
        else fail(i, new NodeOperationError(ctx.getNode(), 'No answer came back for this name, so it is not cleared', { itemIndex: i }));
      }
    } catch (e) { for (const { i } of part) fail(i, e); }
  }
}

async function kyb(ctx, i) {
  const people = (p) => (ctx.getNodeParameter(p, i, {}).row ?? []).filter((r) => String(r.name ?? '').trim()).map((r) => Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== '' && !(k === 'pct' && !v))));
  const country = ctx.getNodeParameter('country', i, '');
  return await call(ctx, i, { method: 'POST', url: '/v1/kyb', body: { company: { name: nameAt(ctx, i), ...(country ? { country } : {}) }, owners: people('owners'), officers: people('officers') } });
}

const field = (displayName, name, extra = {}) => ({ displayName, name, type: 'string', default: '', ...extra });
class SanctionsScreening {
  constructor() {
    this.description = {
      displayName: 'Sanctions Screening', name: 'sanctionsScreening', icon: 'file:screening.svg', group: ['transform'], version: 1,
      subtitle: '={{ {check: "Check a Name", screen: "Full Screen", owners: "Ownership", kyb: "Company, Owners and Officers"}[$parameter["operation"]] }}',
      description: 'Check vendors and customers against sanctions and banned-vendor lists, and see who owns them',
      defaults: { name: 'Sanctions Screening' }, usableAsTool: true, inputs: [NodeConnectionTypes.Main], outputs: [NodeConnectionTypes.Main],
      credentials: [{ name: CREDENTIAL, required: false }],
      properties: [
        { displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'check', options: [
          { name: 'Check a Name (Free)', value: 'check', action: 'Check a name', description: 'Name match on five US lists: DoD 1260H, Section 889, FCC Covered List, UFLPA and BIOSECURE. No key needed.' },
          { name: 'Company, Owners and Officers', value: 'kyb', action: 'Check a company its owners and officers', description: 'One decision for a company and the people behind it, with the ownership rules. Needs a global plan key.' },
          { name: 'Full Screen', value: 'screen', action: 'Screen names', description: 'Hit, review or clear for every item, with misspellings, aliases, OFAC and companies owned by listed parties. Needs a key.' },
          { name: 'Ownership', value: 'owners', action: 'See who owns a company', description: 'Whether listed parties own 50% or more, with the path. Needs a key.' },
        ] },
        field('Name', 'name', { required: true, placeholder: 'e.g. Hangzhou Hikvision', description: 'The company to check. Use an expression to take it from your data.' }),
        field('Country', 'country', { placeholder: 'e.g. DE', description: 'Two-letter country code, if you know it', displayOptions: show('screen', 'kyb') }),
        { displayName: 'Owners', name: 'owners', type: 'fixedCollection', typeOptions: { multipleValues: true }, default: {}, placeholder: 'Add owner', displayOptions: show('kyb'), options: [{ displayName: 'Owner', name: 'row', values: [
          field('Country', 'country'), field('Date of Birth', 'dob', { placeholder: 'YYYY-MM-DD' }), field('Name', 'name'), { displayName: 'Share %', name: 'pct', type: 'number', typeOptions: { minValue: 0, maxValue: 100 }, default: 0, description: 'Leave at 0 if unknown' },
          { displayName: 'Type', name: 'type', type: 'options', options: [{ name: 'Company', value: 'company' }, { name: 'Person', value: 'person' }], default: 'person' }] }] },
        { displayName: 'Officers', name: 'officers', type: 'fixedCollection', typeOptions: { multipleValues: true }, default: {}, placeholder: 'Add officer', displayOptions: show('kyb'), options: [{ displayName: 'Officer', name: 'row', values: [
          field('Country', 'country'), field('Date of Birth', 'dob', { placeholder: 'YYYY-MM-DD' }), field('Name', 'name'), field('Role', 'role')] }] },
        { displayName: 'Keep Input Fields', name: 'keep', type: 'boolean', default: true, description: 'Whether to keep the fields of the incoming item next to the result' },
        { displayName: 'Results are evidence for a compliance review, not a legal determination. Names are sent to feed.tensorust.com.', name: 'notice', type: 'notice', default: '' },
      ],
    };
  }

  async execute() {
    const items = this.getInputData(), operation = this.getNodeParameter('operation', 0), out = new Array(items.length);
    const put = (i, screening) => { out[i] = { json: { ...(this.getNodeParameter('keep', i, true) ? items[i].json : {}), screening }, pairedItem: { item: i } }; };
    const fail = (i, e) => { if (!this.continueOnFail()) throw e; out[i] = { json: { ...items[i].json, error: e.message }, pairedItem: { item: i } }; };
    if (operation === 'screen') await screenAll(this, items, put, fail);
    else for (let i = 0; i < items.length; i++) {
      try { put(i, operation === 'check' ? await check(this, i) : operation === 'kyb' ? await kyb(this, i) : await call(this, i, { method: 'GET', url: '/v1/exposure', qs: { name: nameAt(this, i) } })); } catch (e) { fail(i, e); }
    }
    if (operation === 'check') this.addExecutionHints?.({ location: 'outputPane', message: `This checked five US lists by name. OFAC, misspellings and companies owned by listed parties were not checked: ${link('Full Screen covers them')}.` });
    return [out];
  }
}
exports.SanctionsScreening = SanctionsScreening;
