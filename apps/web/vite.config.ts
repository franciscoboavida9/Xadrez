import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const require = createRequire(import.meta.url);
const sha256 = (data: string | Buffer) => createHash('sha256').update(data);

/**
 * The engine is loaded as a plain worker script, so it is served as-is instead of bundled. The folder
 * is named after its contents: its two files always belong together, and to the build that names them.
 */
function copyEngine() {
  const from = join(dirname(require.resolve('stockfish/package.json')), 'bin');
  const to = join(import.meta.dirname, 'public/engine');
  // The same build the app and the scripts name, see STOCKFISH_BUILD in packages/core.
  const buildFile = join(import.meta.dirname, '../../packages/core/src/engine-build.json');
  const { stockfish } = JSON.parse(readFileSync(buildFile, 'utf8')) as { stockfish: string };
  // When its .wasm does not load, the engine says nothing and the page would wait. This tells it.
  const script =
    readFileSync(join(from, `${stockfish}.js`), 'utf8') +
    "\naddEventListener('unhandledrejection', (event) => reportError(event.reason));\n";
  const wasm = readFileSync(join(from, `${stockfish}.wasm`));
  const version = sha256(script).update(wasm).digest('hex').slice(0, 10);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(join(to, version), { recursive: true });
  writeFileSync(join(to, version, `${stockfish}.js`), script);
  writeFileSync(join(to, version, `${stockfish}.wasm`), wasm);
  process.env['VITE_ENGINE_URL'] = `/engine/${version}/${stockfish}.js`;
}
copyEngine();

/** Flags are served one by one, so only the ones on screen are downloaded. */
cpSync(
  join(dirname(require.resolve('flag-icons/package.json')), 'flags/4x3'),
  join(import.meta.dirname, 'public/flags'),
  { recursive: true },
);

/** Set OFFLINE=off and deploy to take the service worker away from everybody. */
const withOffline = process.env['OFFLINE'] !== 'off';
process.env['VITE_OFFLINE'] = withOffline ? 'on' : '';

/** Writes the service worker, which has to know every file of the build. */
function serviceWorker(): Plugin {
  let dist: string;
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved: ({ root, build }) => void (dist = resolve(root, build.outDir)),
    writeBundle() {
      const source = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');
      const save = (script: string) => writeFileSync(join(dist, 'sw.js'), script);
      if (!withOffline) return save(source('sw-off.js'));
      const all = readdirSync(dist, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(dist.length).replaceAll('\\', '/'))
        // Only for links to the app, never shown in it.
        .filter((url) => url !== '/preview.jpg')
        .sort();
      const isLater = (url: string) => /^\/(flags|models)\/|\/ort-wasm/.test(url);
      const hashes = (urls: string[]) =>
        Object.fromEntries(
          urls.map((url) => [
            url,
            `sha256-${sha256(readFileSync(join(dist, url))).digest('base64')}`,
          ]),
        );
      const versionOf = (files: object) => sha256(JSON.stringify(files)).digest('hex').slice(0, 10);
      const files = hashes(all.filter((url) => !isLater(url)));
      const later = all.filter(isLater);
      const build = JSON.stringify({
        version: versionOf(files),
        files,
        usedVersion: versionOf(hashes(later)),
        later,
      });
      save(`const BUILD = ${build};\n${source('sw.js')}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { target: 'es2023' },
});
