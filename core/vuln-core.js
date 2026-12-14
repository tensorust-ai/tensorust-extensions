// Manifest parsing, lockfile resolution and OSV.dev result shaping for the Dependency Vulnerability Lens.
// Pure functions; network calls take an injected fetch so they can be tested offline.
"use strict";

const OSV_BATCH = "https://api.osv.dev/v1/querybatch";
const OSV_VULN = "https://api.osv.dev/v1/vulns/";
const PRO_URL = "https://sbom.tensorust.com/";

// package.json: dependencies, devDependencies, optionalDependencies, peerDependencies with their line numbers.
function parsePackageJson(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    return [];
  }
  const lines = text.split(/\r?\n/);
  const out = [];
  for (const section of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    const deps = json[section];
    if (!deps || typeof deps !== "object") continue;
    const start = lines.findIndex((l) => new RegExp('^\\s*"' + section + '"\\s*:').test(l));
    for (const [name, spec] of Object.entries(deps)) {
      if (typeof spec !== "string") continue;
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      let line = -1;
      for (let i = Math.max(0, start); i < lines.length; i++) {
        if (new RegExp('^\\s*"' + esc + '"\\s*:').test(lines[i])) { line = i; break; }
      }
      out.push({ name, spec, section, line: Math.max(0, line), ecosystem: "npm" });
    }
  }
  return out;
}

// Cargo.toml: [dependencies]-style tables (including target-specific and workspace), inline and table forms.
function parseCargoToml(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let section = null;
  let tableDep = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/#.*$/, "").trim();
    if (!l) continue;
    const head = l.match(/^\[([^\]]+)\]$/);
    if (head) {
      const h = head[1].trim();
      tableDep = null;
      const sub = h.match(/^(?:target\.[^.]+(?:\.[^.]+)*\.|workspace\.)?(dependencies|dev-dependencies|build-dependencies)(?:\.(.+))?$/);
      if (sub && sub[2]) {
        section = null;
        tableDep = { name: sub[2].replace(/^"|"$/g, ""), section: sub[1], line: i, spec: null, pkg: null };
        out.push(tableDep);
      } else {
        section = sub ? sub[1] : null;
      }
      continue;
    }
    if (tableDep) {
      const v = l.match(/^version\s*=\s*"([^"]+)"/);
      if (v) tableDep.spec = v[1];
      const p = l.match(/^package\s*=\s*"([^"]+)"/);
      if (p) tableDep.pkg = p[1];
      continue;
    }
    if (!section) continue;
    const kv = l.match(/^([A-Za-z0-9_-]+|"[^"]+")\s*=\s*(.+)$/);
    if (!kv) continue;
    const name = kv[1].replace(/^"|"$/g, "");
    const val = kv[2].trim();
    let spec = null;
    let pkg = null;
    if (val.startsWith('"')) spec = val.replace(/^"([^"]*)".*$/, "$1");
    else if (val.startsWith("{")) {
      const v = val.match(/version\s*=\s*"([^"]+)"/);
      if (v) spec = v[1];
      const p = val.match(/package\s*=\s*"([^"]+)"/);
      if (p) pkg = p[1];
      if (/workspace\s*=\s*true/.test(val)) spec = spec || "workspace";
    }
    out.push({ name, section, line: i, spec, pkg });
  }
  return out
    .filter((d) => d.spec && d.spec !== "workspace")
    .map((d) => ({ name: d.pkg || d.name, spec: d.spec, section: d.section, line: d.line, ecosystem: "crates.io" }));
}

// requirements.txt: pinned or ranged PyPI requirements.
function parseRequirements(text) {
  const out = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const l = raw.replace(/\s+#.*$/, "").trim();
    if (!l || l.startsWith("#") || l.startsWith("-")) return;
    const m = l.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*((?:==|>=|~=|<=|!=|>|<)[^;]*)?/);
    if (!m) return;
    out.push({ name: m[1], spec: (m[2] || "").trim(), section: "requirements", line: i, ecosystem: "PyPI" });
  });
  return out;
}

// package-lock.json v2/v3 (packages map) and v1 (dependencies map): top-level installed versions.
function npmLockVersions(text) {
  const map = new Map();
  let j;
  try {
    j = JSON.parse(text);
  } catch (_) {
    return map;
  }
  if (j.packages) {
    for (const [k, v] of Object.entries(j.packages)) {
      const m = k.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)$/);
      if (m && v && v.version) map.set(m[1], v.version);
    }
  } else if (j.dependencies) {
    for (const [k, v] of Object.entries(j.dependencies)) if (v && v.version) map.set(k, v.version);
  }
  return map;
}

// Cargo.lock: every version of every package (a crate can appear more than once).
function cargoLockVersions(text) {
  const map = new Map();
  let name = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (l === "[[package]]") { name = null; continue; }
    const n = l.match(/^name\s*=\s*"([^"]+)"/);
    if (n) { name = n[1]; continue; }
    const v = l.match(/^version\s*=\s*"([^"]+)"/);
    if (v && name) {
      if (!map.has(name)) map.set(name, []);
      map.get(name).push(v[1]);
      name = null;
    }
  }
  return map;
}

function cmpVer(a, b) {
  const pa = String(a).split(/[.+-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const pb = String(b).split(/[.+-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] === undefined ? 0 : pa[i];
    const y = pb[i] === undefined ? 0 : pb[i];
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
}

// The lowest concrete version a requirement allows: "^1.2" -> "1.2.0", "==2.31.0" -> "2.31.0".
function floorVersion(spec) {
  if (!spec) return null;
  const m = String(spec).match(/(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?([-+][0-9A-Za-z.-]+)?/);
  if (!m) return null;
  const part = (p) => (p === undefined || p === "x" || p === "*" ? "0" : p);
  return `${m[1]}.${part(m[2])}.${part(m[3])}${m[4] || ""}`;
}

// Pick the version to check for each dependency: the locked one when a lockfile is present.
function resolve(deps, lock) {
  return deps.map((d) => {
    let version = null;
    let locked = false;
    if (lock && lock.has(d.name)) {
      const v = lock.get(d.name);
      const all = Array.isArray(v) ? v.slice().sort(cmpVer) : [v];
      const floor = floorVersion(d.spec);
      const major = floor ? floor.split(".")[0] : null;
      const same = major ? all.filter((x) => x.split(".")[0] === major) : all;
      version = (same.length ? same : all)[(same.length ? same : all).length - 1];
      locked = true;
    } else if (d.ecosystem === "PyPI") {
      const pin = d.spec.match(/^==\s*([^,\s]+)/);
      version = pin ? pin[1] : null;
    } else {
      version = /^(file:|link:|git|http|workspace:|npm:)/.test(d.spec) ? null : floorVersion(d.spec);
    }
    const exact = !locked && (d.ecosystem === "PyPI" ? !!version : d.ecosystem === "npm" && /^=?\s*\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/.test(String(d.spec).trim()));
    return Object.assign({}, d, { version, locked, exact });
  });
}

function batchBody(resolved) {
  return {
    queries: resolved.filter((d) => d.version).map((d) => ({ package: { name: d.name, ecosystem: d.ecosystem }, version: d.version })),
  };
}

// Fixed version for this package from an OSV record, if the record names one.
function fixedVersion(vuln, name, ecosystem) {
  const fixes = [];
  for (const a of vuln.affected || []) {
    if (!a.package || a.package.name !== name || a.package.ecosystem !== ecosystem) continue;
    for (const r of a.ranges || []) for (const e of r.events || []) if (e.fixed) fixes.push(e.fixed);
  }
  return fixes.length ? fixes.sort(cmpVer)[fixes.length - 1] : null;
}

function severityOf(vuln) {
  const s = (vuln.database_specific && vuln.database_specific.severity) || null;
  return s ? String(s).toUpperCase() : null;
}

// Query OSV for every resolved dependency; returns findings keyed by dependency.
async function scan(resolved, fetchFn, opts) {
  const o = opts || {};
  const withVer = resolved.filter((d) => d.version);
  if (!withVer.length) return [];
  const r = await fetchFn(OSV_BATCH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(batchBody(resolved)) });
  if (!r.ok) throw new Error("OSV HTTP " + r.status);
  const j = await r.json();
  const results = j.results || [];
  const cache = o.cache || new Map();
  const findings = [];
  for (let i = 0; i < withVer.length; i++) {
    const ids = ((results[i] && results[i].vulns) || []).map((v) => v.id);
    if (!ids.length) continue;
    const details = [];
    for (const id of ids.slice(0, o.maxDetails || 10)) {
      let v = cache.get(id);
      if (!v) {
        try {
          const vr = await fetchFn(OSV_VULN + encodeURIComponent(id));
          if (vr.ok) { v = await vr.json(); cache.set(id, v); }
        } catch (_) { /* keep the id without details */ }
      }
      details.push(v || { id });
    }
    const d = withVer[i];
    const fixes = details.map((v) => fixedVersion(v, d.name, d.ecosystem)).filter(Boolean).sort(cmpVer);
    findings.push({
      dep: d,
      ids,
      vulns: details.map((v) => ({ id: v.id, summary: v.summary || "", severity: severityOf(v), aliases: v.aliases || [] })),
      fixedIn: fixes.length ? fixes[fixes.length - 1] : null,
    });
  }
  return findings;
}

function message(f) {
  const d = f.dep;
  const n = f.ids.length;
  const sev = f.vulns.map((v) => v.severity).filter(Boolean);
  const worst = ["CRITICAL", "HIGH", "MODERATE", "MEDIUM", "LOW"].find((s) => sev.includes(s));
  const first = f.vulns[0];
  const head = `${d.name} ${d.version}${d.locked || d.exact ? "" : " (lowest version the range allows; no lockfile)"}: ${n} known ${n === 1 ? "vulnerability" : "vulnerabilities"}`;
  return head + (worst ? `, worst ${worst.toLowerCase()}` : "") + (f.fixedIn ? `. Fixed in ${f.fixedIn}` : "") + (first && first.summary ? `. ${first.summary}` : "");
}

function proUrl(channel) {
  return PRO_URL + "?channel=" + encodeURIComponent(channel);
}

module.exports = {
  OSV_BATCH, OSV_VULN, PRO_URL, parsePackageJson, parseCargoToml, parseRequirements, npmLockVersions, cargoLockVersions,
  cmpVer, floorVersion, resolve, batchBody, fixedVersion, scan, message, proUrl,
};
