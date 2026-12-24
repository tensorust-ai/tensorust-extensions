// fp/pkg/pro.src.mjs
var PRICING_URL = "https://fin.tensorust.com/api/checkout?product=fin&plan=free&channel=npm";
var ProError = class extends Error {
  constructor(status, message) {
    super(`fin-primitives Pro HTTP ${status}: ${message}`);
    this.name = "ProError";
    this.status = status;
  }
};
async function call(base, key, ua, Err, method, path, body, { type = "application/json", as = "json", timeoutMs = 33e4 } = {}) {
  const r = await fetch(base + path, { method, signal: AbortSignal.timeout(timeoutMs), body, headers: { authorization: `Bearer ${key}`, "user-agent": ua, ...body === void 0 ? {} : { "content-type": type } } });
  if (!r.ok) {
    const t = await r.text();
    let m = t;
    try {
      m = JSON.parse(t).error ?? t;
    } catch {
    }
    throw new Err(r.status, String(m).slice(0, 500));
  }
  return as === "raw" ? r : as === "text" ? r.text() : r.json();
}
var Client = class {
  #key;
  constructor({ key = globalThis.process?.env?.FIN_PRIMITIVES_PRO_KEY, url = "https://fin.tensorust.com", timeoutMs = 33e4 } = {}) {
    if (!key?.trim().startsWith("fpp_")) throw new ProError(401, `a key starts with fpp_live_ (set FIN_PRIMITIVES_PRO_KEY; free and paid plans at ${PRICING_URL})`);
    this.#key = key.trim();
    this.url = url.replace(/\/+$/, "");
    this.timeoutMs = timeoutMs;
  }
  #req(method, path, body, as) {
    return call(this.url, this.#key, "fin-primitives-pro-js", ProError, method, path, body && JSON.stringify(body), { as, timeoutMs: this.timeoutMs });
  }
  #run(op, { data, dataUrl, walkForward, oosFraction, rankBy, monteCarlo, periodsPerYear, maxWeight, ...rest }) {
    if (!dataUrl && data == null) throw new TypeError("pass data (bars by symbol, or CSV text) or dataUrl");
    return this.#req("POST", `/api/fin/run?op=${op}`, { ...rest, ...dataUrl ? { data_url: dataUrl } : { data }, walk_forward: walkForward ? { folds: walkForward } : void 0, oos_fraction: oosFraction, rank_by: rankBy, monte_carlo: monteCarlo, periods_per_year: periodsPerYear, max_weight: maxWeight });
  }
  backtest(options) {
    return this.#run("backtest", options);
  }
  sweep(options) {
    return this.#run("sweep", options);
  }
  optimize(options) {
    return this.#run("optimize", { method: "hrp", ...options });
  }
  risk(options) {
    return this.#run("risk", options);
  }
  signals(options) {
    return this.#run("signals", options);
  }
  runs() {
    return this.#req("GET", "/api/fin/runs");
  }
  getRun(id) {
    return this.#req("GET", `/api/fin/run?id=${encodeURIComponent(id)}`);
  }
  runCsv(id, part) {
    return this.#req("GET", `/api/fin/run?format=csv&id=${encodeURIComponent(id)}${part ? `&part=${encodeURIComponent(part)}` : ""}`, void 0, "text");
  }
  monitors() {
    return this.#req("GET", "/api/fin/monitor");
  }
  putMonitor({ name, dataUrl, strategy, webhooks, cadence = "daily" }) {
    return this.#req("PUT", "/api/fin/monitor", { name, data_url: dataUrl, strategy, webhooks, cadence });
  }
  runMonitor(name) {
    return this.#req("POST", `/api/fin/monitor?name=${encodeURIComponent(name)}`);
  }
  deleteMonitor(name) {
    return this.#req("DELETE", `/api/fin/monitor?name=${encodeURIComponent(name)}`);
  }
};
export {
  Client,
  PRICING_URL,
  ProError
};
