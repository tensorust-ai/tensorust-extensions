import { receipt } from '../../../vscode/ai-bill/src/receipt.mjs';
import { serve } from '../../../vscode/ai-bill/src/mcp.mjs';

const TOOLS = ['claude', 'codex', 'muse'];
const arg = process.argv[2];
if (arg === 'mcp') { await serve(); process.exit(0); }
if (arg && !TOOLS.includes(arg)) {
  const asked = arg === '--help' || arg === '-h';
  console[asked ? 'log' : 'error'](`What did your AI coding agent cost, and what did you pay for twice?

  npx breakup-receipt          the last 30 days of Claude Code, or of Codex or Muse Code if you have no Claude Code
  npx breakup-receipt codex    the same for Codex
  npx breakup-receipt muse     the same for Muse Code
  npx breakup-receipt mcp      let your agent answer it: claude mcp add ai-cost -- npx -y breakup-receipt mcp

Reads the token counts already on this computer. Sends nothing anywhere.`);
  process.exit(asked ? 0 : 1);
}
if (process.stderr.isTTY) process.stderr.write('Reading your sessions. This can take a minute if you use agents a lot.\n\n');
for (const tool of arg ? [arg] : TOOLS) {
  const lines = receipt(tool);
  if (!lines) continue;
  console.log(lines.join('\n'));
  if (process.stderr.isTTY) process.stderr.write('\nKeep it on screen: https://open-vsx.org/extension/tensorust/ai-bill\nLower the bill of your own apps: https://crates.io/crates/llm-prices\n');
  process.exit(0);
}
console.error('No sessions found on this computer. If your logs are somewhere else, set CLAUDE_CONFIG_DIR or CODEX_HOME.');
process.exit(1);
