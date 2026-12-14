// Dependency Vulnerability Lens: known vulnerabilities on manifest lines, from OSV.dev.
const vscode = require("vscode");
const path = require("path");
const V = require("./vuln-core.js");

const CHANNEL = "openvsx";
const diags = vscode.languages.createDiagnosticCollection("dep-vuln-lens");
const cache = new Map();
const lastFindings = new Map();
const lensChanged = new vscode.EventEmitter();

function kind(doc) {
  const base = path.basename(doc.uri.fsPath);
  if (base === "package.json") return "npm";
  if (base === "Cargo.toml") return "cargo";
  if (/^requirements.*\.txt$/.test(base)) return "pypi";
  return null;
}

async function readSibling(doc, names) {
  let dir = path.dirname(doc.uri.fsPath);
  for (let up = 0; up < 4; up++) {
    for (const n of names) {
      try {
        const bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(path.join(dir, n)));
        return Buffer.from(bytes).toString("utf8");
      } catch (_) { /* not here */ }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

async function scanDoc(doc, manual) {
  const k = kind(doc);
  if (!k) return;
  const text = doc.getText();
  let deps;
  let lock = null;
  if (k === "npm") {
    deps = V.parsePackageJson(text);
    const l = await readSibling(doc, ["package-lock.json"]);
    if (l) lock = V.npmLockVersions(l);
  } else if (k === "cargo") {
    deps = V.parseCargoToml(text);
    const l = await readSibling(doc, ["Cargo.lock"]);
    if (l) lock = V.cargoLockVersions(l);
  } else deps = V.parseRequirements(text);
  const resolved = V.resolve(deps, lock);
  let findings;
  try {
    findings = await V.scan(resolved, fetch, { cache });
  } catch (e) {
    if (manual) vscode.window.showWarningMessage("Dependency Vulnerability Lens: OSV.dev did not answer (" + e.message + ").");
    return;
  }
  const sevName = vscode.workspace.getConfiguration("depVulnLens").get("severity");
  const sev = { error: vscode.DiagnosticSeverity.Error, information: vscode.DiagnosticSeverity.Information }[sevName] ?? vscode.DiagnosticSeverity.Warning;
  const list = findings.map((f) => {
    const line = doc.lineAt(Math.min(f.dep.line, doc.lineCount - 1));
    const d = new vscode.Diagnostic(line.range, V.message(f), sev);
    d.source = "dep-vuln-lens";
    d.code = { value: f.ids[0], target: vscode.Uri.parse("https://osv.dev/vulnerability/" + encodeURIComponent(f.ids[0])) };
    return d;
  });
  diags.set(doc.uri, list);
  lastFindings.set(doc.uri.toString(), { findings, checked: resolved.filter((d) => d.version).length, locked: !!lock });
  lensChanged.fire();
  if (manual) {
    const msg = findings.length
      ? `${findings.length} of ${resolved.filter((d) => d.version).length} dependencies have known vulnerabilities.`
      : `No known vulnerabilities in ${resolved.filter((d) => d.version).length} dependencies.`;
    const pro = "Watch shipped releases daily";
    const c = await vscode.window.showInformationMessage(msg + " New advisories land against versions you already shipped; SBOM Attest Pro re-checks every release daily and gates CI on exploited ones.", pro);
    if (c === pro) vscode.env.openExternal(vscode.Uri.parse(V.proUrl(CHANNEL)));
  }
}

function activate(ctx) {
  const auto = () => vscode.workspace.getConfiguration("depVulnLens").get("scanOnOpen");
  ctx.subscriptions.push(
    diags,
    vscode.workspace.onDidOpenTextDocument((d) => { if (auto()) scanDoc(d, false); }),
    vscode.workspace.onDidSaveTextDocument((d) => { if (auto()) scanDoc(d, false); }),
    vscode.workspace.onDidCloseTextDocument((d) => { diags.delete(d.uri); lastFindings.delete(d.uri.toString()); }),
    vscode.commands.registerCommand("depVulnLens.scan", () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed || !kind(ed.document)) return vscode.window.showInformationMessage("Open a package.json, Cargo.toml or requirements.txt first.");
      return scanDoc(ed.document, true);
    }),
    vscode.commands.registerCommand("depVulnLens.pro", () => vscode.env.openExternal(vscode.Uri.parse(V.proUrl(CHANNEL)))),
    vscode.languages.registerCodeLensProvider(
      [{ pattern: "**/package.json" }, { pattern: "**/Cargo.toml" }, { pattern: "**/requirements*.txt" }],
      {
        onDidChangeCodeLenses: lensChanged.event,
        provideCodeLenses(doc) {
          const r = lastFindings.get(doc.uri.toString());
          if (!r) return [];
          const range = new vscode.Range(0, 0, 0, 0);
          const title = r.findings.length
            ? `${r.findings.length} vulnerable of ${r.checked} dependencies${r.locked ? "" : " (no lockfile)"}`
            : `No known vulnerabilities in ${r.checked} dependencies`;
          return [
            new vscode.CodeLens(range, { title, command: "depVulnLens.scan" }),
            new vscode.CodeLens(range, { title: "Re-check shipped releases daily: SBOM Attest Pro", command: "depVulnLens.pro" }),
          ];
        },
      }),
  );
  if (auto()) vscode.workspace.textDocuments.forEach((d) => scanDoc(d, false));
}

function deactivate() {}

module.exports = { activate, deactivate };
