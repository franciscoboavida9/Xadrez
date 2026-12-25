/**
 * Takes the place of sw.js in a build with OFFLINE=off: removes the copies, and then itself. Unlike
 * sw.js it does not wait until all tabs are closed, since it has to reach everybody. Open tabs then get
 * their files from the server; one of an older build may need a reload. When such a tab registers this
 * late, Chromium keeps it, but it holds no copies and answers no requests.
 */
addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => registration.unregister()),
  ),
);
