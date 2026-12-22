// One codebase, two add-ons. The build sets __PRODUCT__.
const PRODUCTS = {
  'ai-bill': { id: 'aiBill', title: 'AI Bill', tools: ['claude', 'codex', 'muse'], reads: 'Claude Code, Codex and Muse Code', url: 'https://open-vsx.org/extension/tensorust/ai-bill', logs: 'CLAUDE_CONFIG_DIR, CODEX_HOME or XDG_DATA_HOME', plans: 'Pro, Max or ChatGPT' },
  'muse-code-usage': { id: 'museUsage', title: 'Muse Code Usage', tools: ['muse'], reads: 'Muse Code', url: 'https://open-vsx.org/extension/tensorust/muse-code-usage', logs: 'XDG_DATA_HOME', plans: 'Muse Code' },
};
export const product = PRODUCTS[typeof __PRODUCT__ === 'undefined' ? 'ai-bill' : __PRODUCT__];
