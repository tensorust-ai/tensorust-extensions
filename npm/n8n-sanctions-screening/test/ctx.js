exports.ctx = (NodeClass, params, items = [{ json: {} }], { key = false, cont = false, reply = () => ({}) } = {}) => {
  const sent = [], hints = [], cred = new NodeClass().description.credentials[0].name;
  const send = (keyed) => async function (...a) { const o = a.at(-1); sent.push({ ...o, keyed }); const r = await reply(o); return { statusCode: r.status ?? 200, body: r.body ?? r }; };
  return { sent, hints, run: () => new NodeClass().execute.call({
    getInputData: () => items, getNodeParameter: (n, i, d) => { const v = typeof params[n] === 'function' ? params[n](items[i].json) : params[n]; return v === undefined ? d ?? (n === 'keep' ? true : n === 'input' || n === 'output' || n === 'cached' ? 0 : '') : v; },
    getNode: () => ({ name: 'n', type: 't', typeVersion: 1, parameters: {}, credentials: key ? { [cred]: { id: '1' } } : undefined }), getCredentials: async () => ({ apiKey: 'k', baseUrl: 'http://stand.in/' }),
    continueOnFail: () => cont, addExecutionHints: (h) => hints.push(h), helpers: { httpRequest: send(false), httpRequestWithAuthentication: send(true) } }) };
};
