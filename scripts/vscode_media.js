// Copies the shared core module and the bundled data snapshot into a VS Code extension before packaging.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const root = path.join(__dirname, "..");
const name = process.argv[2];
const dir = path.join(root, "vscode", name);
if (name === "llm-price-lens") {
  fs.copyFileSync(path.join(root, "core", "prices-core.js"), path.join(dir, "prices-core.js"));
  const P = require(path.join(root, "core", "prices-core.js"));
  const raw = JSON.parse(fs.readFileSync(path.join(root, "core", "prices.snapshot.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "media", "prices.json"), JSON.stringify(P.slim(raw)));
} else if (name === "dep-vuln-lens") {
  fs.copyFileSync(path.join(root, "core", "vuln-core.js"), path.join(dir, "vuln-core.js"));
}
execFileSync("python", [path.join(root, "scripts", "make_icon.py"), path.join(dir, "media", "icon.png"), name], { stdio: "inherit" });
