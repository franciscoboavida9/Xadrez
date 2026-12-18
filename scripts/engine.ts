/** Engines run from Node: the app's own build, and a native Stockfish for the deep reference. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { STOCKFISH_BUILD, type UciTransport } from '../packages/core/src';

const APP_ENGINE = join(
  dirname(createRequire(import.meta.url).resolve('stockfish/package.json')),
  `bin/${STOCKFISH_BUILD}.js`,
);
/** Official Stockfish 19 build; only scripts/reference.ts needs it. */
const NATIVE_ENGINE = process.env['STOCKFISH'] ?? 'scripts/.cache/stockfish/stockfish.exe';

function transport(command: string, args: string[]): UciTransport {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  return {
    send: (line) => void child.stdin.write(`${line}\n`),
    onLine: (listener) => void lines.on('line', listener),
    onError: (listener) => void child.on('error', listener),
    terminate: () => void child.kill(),
  };
}

export const nodeTransport = (): UciTransport => transport(process.execPath, [APP_ENGINE]);

export function nativeTransport(): UciTransport {
  if (!existsSync(NATIVE_ENGINE))
    throw new Error(
      `No native Stockfish at ${NATIVE_ENGINE}. Download Stockfish 19 from stockfishchess.org, or set STOCKFISH.`,
    );
  return transport(NATIVE_ENGINE, []);
}
