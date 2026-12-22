// Reads the logs away from the editor's own thread.
import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import { report, scan, sources } from './core.mjs';
import { product } from './product.mjs';

const VERSION = 1;
let files = {};
try {
  const kept = JSON.parse(fs.readFileSync(workerData.cache, 'utf8'));
  if (kept.version === VERSION) files = kept.files;
} catch { /* first run */ }
files = scan(files, { from: sources().filter((s) => product.tools.includes(s.tool)) });
const result = report(files);
for (const f of Object.values(files)) for (const r of f.records) delete r.life;
try {
  const tmp = `${workerData.cache}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ version: VERSION, files }));
  fs.renameSync(tmp, workerData.cache);
} catch { /* it is read again next time */ }
parentPort.postMessage(result);
