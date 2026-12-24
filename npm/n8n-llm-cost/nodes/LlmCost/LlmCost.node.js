'use strict';
const { NodeApiError, NodeConnectionTypes, NodeOperationError } = require('n8n-workflow');
const { GENERATED, lookup, lookupProvider, setUpgradeNotices } = require('./prices.js');
setUpgradeNotices(false);
const CREDENTIAL = 'llmPricesProApi', BUY = 'https://prices.tensorust.com/checkout?plan=pro&channel=n8n-node';
const link = (text) => `<a href="${BUY}" target="_blank">${text}</a>`;
const show = (...operation) => ({ show: { operation } });
const round = (x) => Number(x.toPrecision(10));

const find = (id) => {
  const direct = lookup(id), at = id.indexOf('/');
  return direct ?? (at > 0 ? lookupProvider(id.slice(0, at), id.slice(at + 1)) : null);
};
function usageAt(ctx, i) {
  const n = (p) => { const v = Number(ctx.getNodeParameter(p, i) || 0); if (!Number.isSafeInteger(v) || v < 0) throw new NodeOperationError(ctx.getNode(), `${p === 'input' ? 'Input' : p === 'output' ? 'Output' : 'Cached input'} tokens must be a whole number`, { itemIndex: i }); return v; };
  const u = { input: n('input'), output: n('output'), cached: n('cached') };
  if (u.cached > u.input) throw new NodeOperationError(ctx.getNode(), 'Cached input tokens are part of the input tokens, so they cannot be more', { itemIndex: i });
  return u;
}
const usd = (price, u) => price?.costUsage({ input: u.input - u.cached, cache_read: u.cached, output: u.output })?.total ?? null;
const modelAt = (ctx, i) => {
  const m = String(ctx.getNodeParameter('model', i) ?? '').trim();
  if (!m) throw new NodeOperationError(ctx.getNode(), 'Model is missing', { itemIndex: i });
  return m;
};

async function pro(ctx, i, req) {
  if (!ctx.getNode().credentials?.[CREDENTIAL]) throw new NodeOperationError(ctx.getNode(), 'This needs LLM Prices Pro', { itemIndex: i, description: `${link('Get a key, $39 a month')}, then add it to this node as a credential. "Price AI Usage" and "Compare Models" work without one.` });
  const { baseUrl } = await ctx.getCredentials(CREDENTIAL, i);
  const r = await ctx.helpers.httpRequestWithAuthentication.call(ctx, CREDENTIAL, { json: true, returnFullResponse: true, ignoreHttpStatusErrors: true, ...req, url: String(baseUrl || 'https://prices.tensorust.com').replace(/\/+$/, '') + req.url, headers: { Accept: 'application/json', 'User-Agent': 'n8n-nodes-llm-cost' } });
  if (r.statusCode >= 200 && r.statusCode < 300) return r.body;
  const why = String(r.body?.error?.message ?? r.body?.error ?? `HTTP ${r.statusCode}`);
  throw new NodeApiError(ctx.getNode(), { error: why }, { message: why, httpCode: String(r.statusCode), itemIndex: i, description: [401, 402, 403].includes(r.statusCode) ? link('Plans and keys') : undefined });
}

async function cheaper(ctx, items) {
  const sum = new Map();
  for (let i = 0; i < items.length; i++) {
    const model = modelAt(ctx, i), u = usageAt(ctx, i), s = sum.get(model) ?? { model, uncached_input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, requests: 0 };
    s.uncached_input_tokens += u.input - u.cached; s.cached_input_tokens += u.cached; s.output_tokens += u.output; s.requests++;
    sum.set(model, s);
  }
  return await pro(ctx, 0, { method: 'POST', url: '/v1/optimize', body: { usage: [...sum.values()], period_days: ctx.getNodeParameter('days', 0) } });
}

const tokens = (displayName, name, description, placeholder) => ({ displayName, name, type: 'number', typeOptions: { minValue: 0 }, default: 0, description, hint: placeholder, displayOptions: show('price', 'compare', 'cheaper') });
class LlmCost {
  constructor() {
    this.description = {
      displayName: 'LLM Cost', name: 'llmCost', icon: 'file:cost.svg', group: ['transform'], version: 1,
      subtitle: '={{ {price: "Price AI Usage", compare: "Compare Models", cheaper: "Find a Cheaper Mix", history: "Price History"}[$parameter["operation"]] }}',
      description: 'See what your AI steps cost in dollars, compare models and find a cheaper mix',
      defaults: { name: 'LLM Cost' }, usableAsTool: true, inputs: [NodeConnectionTypes.Main], outputs: [NodeConnectionTypes.Main],
      credentials: [{ name: CREDENTIAL, required: false }],
      properties: [
        { displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'price', options: [
          { name: 'Compare Models (Free)', value: 'compare', action: 'Compare models', description: 'What the same tokens cost on several models. Worked out inside n8n, no key needed.' },
          { name: 'Find a Cheaper Mix', value: 'cheaper', action: 'Find a cheaper mix', description: 'The cheapest models for all incoming items together, with the monthly saving, at prices refreshed every hour. Needs LLM Prices Pro.' },
          { name: 'Price AI Usage (Free)', value: 'price', action: 'Price AI usage', description: 'Add the cost in dollars to every item. Worked out inside n8n, no key needed.' },
          { name: 'Price History', value: 'history', action: 'Get price history', description: 'Every price a model has had since tracking began. Needs LLM Prices Pro.' },
        ] },
        { displayName: 'Model', name: 'model', type: 'string', required: true, default: '', placeholder: 'e.g. gpt-4o-mini', description: 'The model ID as the provider writes it, or provider/model', displayOptions: show('price', 'cheaper', 'history') },
        { displayName: 'Models', name: 'models', type: 'string', required: true, default: '', placeholder: 'e.g. gpt-4o-mini, claude-haiku-5-5', description: 'Model IDs with commas between them, 20 at most', displayOptions: show('compare') },
        { displayName: 'Provider', name: 'provider', type: 'string', required: true, default: '', placeholder: 'e.g. openai', displayOptions: show('history') },
        tokens('Input Tokens', 'input', 'All input tokens, cached ones included', 'n8n calls these promptTokens'),
        tokens('Output Tokens', 'output', 'Output tokens, reasoning included', 'n8n calls these completionTokens'),
        tokens('Cached Input Tokens', 'cached', 'The part of the input tokens read from the prompt cache'),
        { displayName: 'Days Covered', name: 'days', type: 'number', typeOptions: { minValue: 1, maxValue: 366 }, default: 30, description: 'How many days of use the incoming items cover, to work out the monthly saving', displayOptions: show('cheaper') },
        { displayName: 'Sends model names and token counts to prices.tensorust.com, nothing else.', name: 'notice', type: 'notice', default: '', displayOptions: show('cheaper') },
      ],
    };
  }

  async execute() {
    const items = this.getInputData(), operation = this.getNodeParameter('operation', 0), out = [], unknown = new Set();
    if (operation === 'cheaper') {
      const all = items.map((_, item) => ({ item }));
      try { return [[{ json: await cheaper(this, items), pairedItem: all }]]; } catch (e) { if (!this.continueOnFail()) throw e; return [[{ json: { error: e.message }, pairedItem: all }]]; }
    }
    for (let i = 0; i < items.length; i++) {
      const push = (json) => out.push({ json, pairedItem: { item: i } });
      try {
        if (operation === 'history') push(await pro(this, i, { method: 'GET', url: `/v1/history/${encodeURIComponent(this.getNodeParameter('provider', i))}/${encodeURIComponent(modelAt(this, i))}` }));
        else {
          const u = usageAt(this, i), cost = (id) => { const p = find(id), c = usd(p, u); if (c === null) unknown.add(id); return { model: id, provider: p?.provider ?? null, usd: c === null ? null : round(c) }; };
          if (operation === 'price') push({ ...items[i].json, llm_cost: { ...cost(modelAt(this, i)), prices_as_of: GENERATED } });
          else {
            const ids = String(this.getNodeParameter('models', i)).split(',').map((s) => s.trim()).filter(Boolean);
            if (!ids.length || ids.length > 20) throw new NodeOperationError(this.getNode(), 'Give 1 to 20 model IDs with commas between them', { itemIndex: i });
            push({ models: ids.map(cost).sort((a, b) => (a.usd ?? Infinity) - (b.usd ?? Infinity)), prices_as_of: GENERATED });
          }
        }
      } catch (e) { if (!this.continueOnFail()) throw e; push({ ...items[i].json, error: e.message }); }
    }
    if (unknown.size) this.addExecutionHints?.({ location: 'outputPane', type: 'warning', message: `No list price known for: ${[...unknown].slice(0, 5).join(', ').replace(/[<>&]/g, '')}. Their cost is empty, not zero.` });
    else if (operation !== 'history') this.addExecutionHints?.({ location: 'outputPane', message: `List prices of ${GENERATED}. ${link('LLM Prices Pro')} finds a cheaper mix for this usage at prices refreshed every hour.` });
    return [out];
  }
}
exports.LlmCost = LlmCost;
