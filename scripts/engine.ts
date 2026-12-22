/** The app's own engine build, run from Node. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { STOCKFISH_BUILD, type UciTransport } from '../packages/core/src';

const APP_ENGINE = join(
  dirname(createRequire(import.meta.url).resolve('stockfish/package.json')),
  `bin/${STOCKFISH_BUILD}.js`,
);

export function nodeTransport(): UciTransport {
  const child = spawn(process.execPath, [APP_ENGINE], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  return {
    send: (line) => void child.stdin.write(`${line}\n`),
    onLine: (listener) => void lines.on('line', listener),
    onError: (listener) => void child.on('error', listener),
    terminate: () => void child.kill(),
  };
}
