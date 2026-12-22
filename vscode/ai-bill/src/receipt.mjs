import { elsewhere, lastMonth, report, usd } from './core.mjs';

const NAMES = { claude: 'CLAUDE CODE', codex: 'CODEX', muse: 'MUSE CODE' };
const WHY = { break: 'came back after a break', changed: 'prompt changed', model: 'switched models' };
const WIDE = 42;
const mid = (s) => ' '.repeat(Math.max(0, Math.floor((WIDE - s.length) / 2))) + s;
const row = (a, b) => `${a.slice(0, WIDE - b.length - 1).padEnd(WIDE - b.length)}${b}`;
const day = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** The receipt as lines, or null when the tool left no sessions here. */
export function receipt(tool = 'claude', options = {}) {
  const found = lastMonth(tool, options);
  if (!found) return null;
  const { files, end } = found, m = report(files, end).month;
  if (!m.requests) return null;
  const others = elsewhere(files, end).filter((x) => !m.models[x.model.replace(/^meta\//, '')]);
  const start = new Date(end); start.setDate(start.getDate() - 29);
  const line = '-'.repeat(WIDE);
  const models = Object.entries(m.models).sort((a, b) => b[1].usd - a[1].usd);
  const why = Object.entries(m.why).sort((a, b) => b[1] - a[1]);
  return [
    mid('B R E A K U P   R E C E I P T'), mid(NAMES[tool]), mid(`${day(start)} to ${day(end)}`), line,
    ...models.slice(0, 5).map(([k, x]) => row(k, usd(x.usd))),
    ...(models.length > 5 ? [row(`${models.length - 5} more models`, usd(models.slice(5).reduce((n, [, x]) => n + x.usd, 0)))] : []),
    line, row(`TOTAL (${m.requests.toLocaleString('en-US')} requests)`, usd(m.usd)),
    ...(m.twice >= 0.01 ? [row('  of which PAID TWICE', usd(m.twice)), ...why.map(([k, x]) => row(`    ${WHY[k]}`, usd(x)))] : ['  nothing paid twice. Respect.']),
    line, 'THE SAME TOKENS ELSEWHERE', ...others.map((x) => row(x.name, usd(x.usd))),
    line, 'API list prices. Plans bill differently,', 'and other models count tokens differently.', '', mid("It's not you. It's the cache."), mid('npx breakup-receipt'),
  ];
}
