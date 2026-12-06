import React from 'react';
import ReactDOM from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import App from './App';
import { I18nProvider } from './i18n/I18nProvider';
import './styles.css';
import './styles-journal.css';
import './theme.css';
import './os.css';
import './theme-ambra-auto.css';
import './theme-ambra.css';
import { applyTheme, readTheme } from './lib/theme';

// Il colore scelto si applica prima del primo disegno, così non c'è un lampo dell'altro colore.
applyTheme(readTheme());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
      {/* Visite anonime, senza cookie. Si tolgono i parametri (?ref=, codici) prima di inviare. */}
      <Analytics beforeSend={(e) => ({ ...e, url: e.url.split('?')[0].split('#')[0] })} />
    </I18nProvider>
  </React.StrictMode>
);
