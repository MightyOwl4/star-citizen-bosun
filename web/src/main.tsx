import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { Providers } from '@/app/providers';
import { initReporting } from '@/lib/report';
// Brand fonts (picked 2026-07-18, docs/design-mocks/font-compare.html) — self-hosted,
// bundled by Vite; weights limited to what the UI actually uses.
import '@fontsource/michroma/400.css'; // display (single-weight)
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@/styles/global.scss';

// A deploy landed under this session: the old deployment's hashed
// chunks are gone, so the next lazy import fails. Reload once to pick
// up the new index.html; the guard keeps a genuinely broken deploy
// from reload-looping.
window.addEventListener('vite:preloadError', (event) => {
  const KEY = 'bosun.reloadedForPreloadError';
  if (sessionStorage.getItem(KEY) === __APP_COMMIT__) return;
  sessionStorage.setItem(KEY, __APP_COMMIT__);
  event.preventDefault();
  window.location.reload();
});

initReporting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <App />
    </Providers>
  </StrictMode>,
);
