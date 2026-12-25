/**
 * Takes the place of sw.js in a build with OFFLINE=off, whose page removes the worker and the copies
 * (main.tsx). This does the same once all tabs are closed, for when that page cannot open any more. No
 * `skipWaiting` here either, for the reason in sw.js: one run of offline-check.ts in about ten hung.
 */
addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => registration.unregister()),
  ),
);
