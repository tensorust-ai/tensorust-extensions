import { build } from 'esbuild';
const common = { bundle: true, platform: 'node', target: 'node18', format: 'cjs', minify: true, alias: { 'llm-prices': process.env.LLM_PRICES || '../../../llm-prices/js/src/index.ts' }, logLevel: 'warning' };
await build({ ...common, entryPoints: ['src/extension.mjs'], outfile: 'dist/extension.js', external: ['vscode'] });
await build({ ...common, entryPoints: ['src/worker.mjs'], outfile: 'dist/worker.js' });
await build({ ...common, entryPoints: ['src/core.mjs', 'src/view.mjs'], outdir: 'dist-test', minify: false, format: 'esm', outExtension: { '.js': '.mjs' } });
