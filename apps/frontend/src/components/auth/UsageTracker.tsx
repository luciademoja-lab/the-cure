import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { apiPost } from '../../lib/api';

const PING_MS = 60_000;
const SESSION_KEY = 'elayra-session-logged';

/**
 * Uso dell'app (solo per chi ha un account): un accesso per sessione del browser, le pagine aperte
 * e un segnale di presenza ogni minuto mentre la pagina è visibile. Non legge né manda contenuti.
 */
export function UsageTracker() {
  const { pathname } = useLocation();

  useEffect(() => {
    try {
      if (!window.sessionStorage.getItem(SESSION_KEY)) {
        window.sessionStorage.setItem(SESSION_KEY, '1');
        void apiPost('/api/track', { kind: 'login' }).catch(() => undefined);
      }
    } catch {
      /* senza sessionStorage si conta solo la pagina */
    }
  }, []);

  useEffect(() => {
    void apiPost('/api/track', { kind: 'page_view', path: pathname }).catch(() => undefined);
  }, [pathname]);

  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === 'visible') void apiPost('/api/track', { kind: 'ping' }).catch(() => undefined);
    };
    const id = window.setInterval(ping, PING_MS);
    document.addEventListener('visibilitychange', ping);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', ping);
    };
  }, []);

  return null;
}
