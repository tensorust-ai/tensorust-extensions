# Dependency Vulnerability Lens

Known vulnerabilities, on the line where you declared the dependency.

Open a `package.json`, `Cargo.toml` or `requirements.txt` and every dependency with a published advisory gets a diagnostic with the advisory id, severity, summary and the version that fixes it. The Problems panel lists them all; click the advisory id for the full record.

- Checks the version you actually install: reads `package-lock.json` and `Cargo.lock` (walking up to the workspace root). Without a lockfile it checks exact pins, or the lowest version a range allows, and says so.
- npm, crates.io (inline, table, renamed, workspace and target-specific dependencies) and PyPI.
- Scans on open and save, or run `Dependency Vulnerability Lens: Scan this manifest`.
- Advisory data from [OSV.dev](https://osv.dev). Only package names and versions are sent; no source code.

## Advisories keep arriving after you ship

A release that is clean today gets new advisories next month. [SBOM Attest Pro](https://sbom.tensorust.com/?channel=openvsx) re-checks every release you shipped against new advisories every day, posts to your webhook the first time one is affected, gates CI on what is actually exploited (CISA KEV, EPSS), tracks release-to-release dependency and licence drift, and keeps a signed ledger your customers and auditors can verify.

Settings: `depVulnLens.scanOnOpen`, `depVulnLens.severity`.
