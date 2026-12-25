/* global BUILD, clients */
/**
 * Keeps a copy of the app in the browser, so it opens and analyses without internet. vite.config.ts
 * writes `BUILD` above this: the files of this build with their hashes, and the big ones that are only
 * kept after they were used.
 *
 * Every build has a cache of its own. Its files have a hash in their address, so a page finds its own
 * in any cache and never those of another build. A new build is saved next to the one before, and
 * takes over, and deletes it, once all pages were closed. Until then it already is the build that opens.
 * It does not take over sooner (`skipWaiting`), because that would delete files which an open page of
 * the build before may still load. Doing it only when a single page is left was tried: it often did
 * not happen, and in some runs of offline-check.ts no page opened any more.
 */
const CACHE = `app-${BUILD.version}`;
/** The files that are kept once used have no hash in their address, so the name has one of them all. */
const USED = `used-${BUILD.usedVersion}`;
const PAGE = '/index.html';
/** How long the server may take before the copy of the page is shown. */
const PATIENCE_MS = 3000;

/**
 * The page comes last: with it a cache is complete. What an install that broke off left behind is
 * thrown away: Safari's engine still shows those files to the next install, and then loses them.
 */
async function install() {
  if (!(await (await caches.open(CACHE)).match(PAGE))) await caches.delete(CACHE);
  const cache = await caches.open(CACHE);
  const save = async (url) => {
    if (await cache.match(url)) return;
    // The hash refuses files of another build, when a new one goes live halfway.
    const response = await fetch(url, { integrity: BUILD.files[url] });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await cache.put(url, response);
  };
  await Promise.all(
    Object.keys(BUILD.files)
      .filter((url) => url !== PAGE)
      .map(save),
  );
  await save(PAGE);
}

async function activate() {
  const old = (await caches.keys()).filter((name) => name !== CACHE && name !== USED);
  await Promise.all(old.map((name) => caches.delete(name)));
  await clients.claim();
}

/** The page of the newest complete build. */
async function savedPage() {
  for (const name of (await caches.keys()).reverse()) {
    const page = await (await caches.open(name)).match(PAGE);
    if (page) return page;
  }
}

async function openPage(request) {
  const late = new Promise((_, reject) => setTimeout(reject, PATIENCE_MS));
  const response = await Promise.race([fetch(request), late]).catch(() => null);
  if (response && response.status < 500) return response;
  return (await savedPage()) ?? response ?? fetch(request);
}

async function openFile(request) {
  const saved = await caches.match(request, { ignoreSearch: true, ignoreVary: true });
  if (saved) return saved;
  const { pathname } = new URL(request.url);
  const later = BUILD.later.includes(pathname);
  // The browser's own cache may still have one from before, for a month.
  const response = await fetch(request, later ? { cache: 'no-cache' } : undefined);
  const name = BUILD.files[pathname] ? CACHE : later && USED;
  if (response.ok && name) {
    const copy = response.clone();
    // Without room for it the app still works.
    caches
      .open(name)
      .then((cache) => cache.put(request, copy))
      .catch(() => undefined);
  }
  return response;
}

addEventListener('install', (event) => event.waitUntil(install()));
addEventListener('activate', (event) => event.waitUntil(activate()));
addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(request.mode === 'navigate' ? openPage(request) : openFile(request));
});
