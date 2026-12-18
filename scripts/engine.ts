/** Engines run from Node: the app's own build, and a native Stockfish for the deep reference. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { UciTransport } from '../packages/core/src';

/** The app's engine build, named as in the app's saved analyses. */
export const APP_ENGINE_NAME = 'stockfish-19-lite-single';
const APP_ENGINE = join(
  dirname(createRequire(import.meta.url).resolve('stockfish/package.json')),
  `bin/${APP_ENGINE_NAME}.js`,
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
