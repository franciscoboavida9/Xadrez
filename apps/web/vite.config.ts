import { appendFileSync, copyFileSync, cpSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const require = createRequire(import.meta.url);

/** The engine is loaded as a plain worker script, so it is served as-is instead of bundled. */
function copyEngine() {
  const from = join(dirname(require.resolve('stockfish/package.json')), 'bin');
  const to = join(import.meta.dirname, 'public/engine');
  // The same build the app and the scripts name, see STOCKFISH_BUILD in packages/core.
  const buildFile = join(import.meta.dirname, '../../packages/core/src/engine-build.json');
  const { stockfish } = JSON.parse(readFileSync(buildFile, 'utf8')) as { stockfish: string };
  mkdirSync(to, { recursive: true });
  for (const file of [`${stockfish}.js`, `${stockfish}.wasm`])
    copyFileSync(join(from, file), join(to, file));
  // When its .wasm does not load, the engine says nothing and the page would wait. This tells it.
  appendFileSync(
    join(to, `${stockfish}.js`),
    "\naddEventListener('unhandledrejection', (event) => reportError(event.reason));\n",
  );
}
copyEngine();

/** Flags are served one by one, so only the ones on screen are downloaded. */
cpSync(
  join(dirname(require.resolve('flag-icons/package.json')), 'flags/4x3'),
  join(import.meta.dirname, 'public/flags'),
  { recursive: true },
);

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { target: 'es2023' },
});
