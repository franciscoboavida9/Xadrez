import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { App } from './App';
import { warmUp } from './analysis/analyse';
import { trackVisits } from './library/jobs';
import { countVisits } from './visits';
import './index.css';
import './app.css';

trackVisits();
countVisits();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Otherwise a change of screen waits for everything else: 0.2 s to open a review instead of 0.05. */}
    <BrowserRouter useTransitions={false}>
      <Routes>
        <Route path="/game/:id" element={<App />} />
        <Route path="/player/:name" element={<App />} />
        <Route path="/player/lichess/:lichess" element={<App />} />
        <Route path="*" element={<App />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);

/** For a build with OFFLINE=off, see vite.config.ts. */
async function removeCopies() {
  await (await navigator.serviceWorker.getRegistration())?.unregister();
  for (const name of await caches.keys()) await caches.delete(name);
}

// Once the first screen is there, load the engine and opening book for later, and keep a copy of the
// app for when there is no internet. That uses what is downloaded by then.
setTimeout(() => {
  warmUp();
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const work = import.meta.env['VITE_OFFLINE']
    ? navigator.serviceWorker.register('/sw.js')
    : removeCopies();
  // The app works without it, and the next visit tries again.
  work.catch(() => undefined);
}, 1500);
