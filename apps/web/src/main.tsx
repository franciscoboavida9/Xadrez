import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import './index.css';

const LibraryPage = lazy(async () => ({
  default: (await import('./library/LibraryPage')).LibraryPage,
}));
const ReviewPage = lazy(async () => ({
  default: (await import('./review/ReviewPage')).ReviewPage,
}));
const SettingsPage = lazy(async () => ({ default: (await import('./SettingsPage')).SettingsPage }));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense>
        <Routes>
          <Route path="/game/:id" element={<ReviewPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<LibraryPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);

// Once the first screen is there, load the engine, rating model and opening book for later.
setTimeout(() => void import('./analysis/analyse').then(({ warmUp }) => warmUp()), 1500);
