/** The app's engine, run from Node. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { UciTransport } from '../packages/core/src';

const engineFile = join(
  dirname(createRequire(import.meta.url).resolve('stockfish/package.json')),
  'bin/stockfish-19-lite-single.js',
);

export function nodeTransport(): UciTransport {
  const child = spawn(process.execPath, [engineFile], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  return {
    send: (line) => void child.stdin.write(`${line}\n`),
    onLine: (listener) => void lines.on('line', listener),
    onError: (listener) => void child.on('error', listener),
    terminate: () => void child.kill(),
  };
}
