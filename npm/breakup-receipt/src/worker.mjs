import { parentPort, workerData } from 'node:worker_threads';
import { receipt } from '../../../vscode/ai-bill/src/receipt.mjs';

parentPort.postMessage((workerData ? [workerData] : ['claude', 'codex', 'muse']).reduce((found, tool) => found ?? receipt(tool), null));
