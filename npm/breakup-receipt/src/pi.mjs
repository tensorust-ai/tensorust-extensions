// The Pi add-on: /breakup prints the receipt in the chat. It is not sent to the model.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { Box, Text } from '@earendil-works/pi-tui';

const TOOLS = ['claude', 'codex', 'muse'];
const read = (tool) => new Promise((done, fail) => {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { workerData: tool });
  worker.once('message', done);
  worker.once('error', fail);
});

export default function aiBill(pi) {
  // Older Pi versions cannot draw an entry of their own; they get the same text as a notice.
  pi.registerEntryRenderer?.('breakup-receipt', (entry, _options, theme) => {
    const box = new Box(2, 1, (text) => theme.bg('customMessageBg', text));
    for (const line of entry.data.lines) box.addChild(new Text(line.includes('PAID TWICE') ? theme.fg('warning', line) : line, 0, 0));
    return box;
  });
  pi.registerCommand('breakup', {
    description: 'What Claude Code cost you, what you paid twice, and the same tokens elsewhere (or: /breakup codex, /breakup muse)',
    getArgumentCompletions: (prefix) => TOOLS.filter((t) => t.startsWith(prefix)).map((value) => ({ value, label: value })),
    handler: async (args, ctx) => {
      const tool = args?.trim();
      if (tool && !TOOLS.includes(tool)) { ctx.ui.notify('Use /breakup, /breakup codex or /breakup muse', 'warning'); return; }
      ctx.ui.setStatus('breakup-receipt', 'Reading old sessions');
      try {
        const lines = await read(tool || undefined);
        if (lines && pi.registerEntryRenderer) pi.appendEntry('breakup-receipt', { lines });
        else if (lines) ctx.ui.notify(lines.join('\n'), 'info');
        else ctx.ui.notify('No Claude Code, Codex or Muse Code sessions found on this computer', 'info');
      } catch (e) {
        ctx.ui.notify(`Breakup receipt could not read the sessions: ${e.message}`, 'error');
      } finally { ctx.ui.setStatus('breakup-receipt', undefined); }
    },
  });
  pi.on('session_start', (_event, ctx) => {
    // Said once, ever.
    const seen = path.join(homedir(), '.breakup-receipt', 'pi-hello');
    if (!ctx.hasUI || existsSync(seen)) return;
    try { mkdirSync(path.dirname(seen), { recursive: true }); writeFileSync(seen, ''); } catch { return; }
    ctx.ui.notify('Breakup receipt: type /breakup to see what Claude Code cost you', 'info');
  });
}
