import { build } from 'esbuild';
import fs from 'node:fs';
const common = { bundle: true, platform: 'node', target: 'node18', format: 'cjs', minify: true, alias: { 'llm-prices': process.env.LLM_PRICES || '../../../llm-prices/js/src/index.ts' }, logLevel: 'warning' };
for (const [name, out] of [['ai-bill', 'dist'], ['muse-code-usage', '../muse-code-usage/dist']]) {
  const own = { ...common, define: { __PRODUCT__: JSON.stringify(name) } };
  await build({ ...own, entryPoints: ['src/extension.mjs'], outfile: `${out}/extension.js`, external: ['vscode'] });
  await build({ ...own, entryPoints: ['src/worker.mjs'], outfile: `${out}/worker.js` });
}
await build({ ...common, define: { __CHANNEL__: '"ai-bill-mcp"', __VERSION__: JSON.stringify(JSON.parse(fs.readFileSync('package.json', 'utf8')).version) }, entryPoints: ['src/mcp-main.mjs'], outfile: 'dist/mcp.js' });
await build({ ...common, entryPoints: ['src/core.mjs', 'src/view.mjs', 'src/receipt.mjs'], outdir: 'dist-test', minify: false, format: 'esm', outExtension: { '.js': '.mjs' } });
