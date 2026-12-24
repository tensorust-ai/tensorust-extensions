import { build } from 'esbuild';
import { readFileSync, rmSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
const common = { bundle: true, platform: 'node', target: 'node20', format: 'esm', minify: true, alias: { 'llm-prices': process.env.LLM_PRICES || '../../../llm-prices/js/src/index.ts' }, logLevel: 'warning' };
await build({ ...common, define: { __CHANNEL__: '"breakup-receipt-mcp"', __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) }, entryPoints: ['src/cli.mjs'], outfile: 'dist/cli.js', banner: { js: '#!/usr/bin/env node' } });
await build({ ...common, entryPoints: ['src/worker.mjs'], outfile: 'dist/worker.js' });
await build({ ...common, entryPoints: ['src/pi.mjs'], outfile: 'dist/pi.js', external: ['@earendil-works/*'], minify: false });
