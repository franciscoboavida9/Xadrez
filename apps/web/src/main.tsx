import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { App } from './App';
import { warmUp } from './analysis/analyse';
import './index.css';
import './app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/game/:id" element={<App />} />
        <Route path="*" element={<App />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);

// Once the first screen is there, load the engine and opening book for later, and keep a copy of the
// app for when there is no internet. That uses what is downloaded by then.
setTimeout(() => {
  warmUp();
  if (import.meta.env['VITE_OFFLINE'] && import.meta.env.PROD)
    navigator.serviceWorker
      ?.register('/sw.js')
      // The app works without it, and the next visit tries again.
      .catch(() => undefined);
}, 1500);
