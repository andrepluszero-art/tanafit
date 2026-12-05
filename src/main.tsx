import './zod-setup';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { registerPwa } from './app/pwa';
import { toIsoDate } from './engine';
import { initI18n } from './i18n';
import { applyTheme, getTheme } from './lib/theme';
import { flushStore, initStore } from './store';
import { resetV1Database, TanafitDb } from './store/db';
import { createDexiePersistence } from './store/persistence';

initI18n();
applyTheme(getTheme());

// Version 1 data is dropped; without IndexedDB there is nothing to drop and initStore falls back to memory.
void resetV1Database()
  .catch(() => false)
  .then((v1Reset) => {
    const db = new TanafitDb();
    return initStore({
      persistence: createDexiePersistence(db),
      partnerPersistence: createDexiePersistence(db, 'p2'),
      today: toIsoDate(new Date()),
      v1Reset,
    });
  });

// Make sure the last edits are written before the page goes away.
window.addEventListener('pagehide', () => void flushStore());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void flushStore();
});

// Ask the browser not to evict our data under storage pressure; the answer does not matter here.
void navigator.storage?.persist?.()?.catch(() => undefined);

void registerPwa();

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root is missing from index.html');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
