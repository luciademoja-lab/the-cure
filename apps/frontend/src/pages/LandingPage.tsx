import { Link } from 'react-router-dom';
import { useTranslation } from '../i18n/I18nProvider';
import { useAuth } from '../contexts/AuthContext';
import { GUEST_FOCUS_EVENT, GuestHome } from '../components/guest/GuestHome';

/**
 * Home: dentro il cerchio del menu c'è solo il titolo; chi non ha ancora un account incontra subito Elayra.
 * Il pulsante per iniziare sta in alto a sinistra, sotto il marchio; il sottotitolo sotto il cerchio.
 */
export function LandingPage() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();

  return (
    <main className="landing-page">
      <div className="landing-cta">
        {isAuthenticated ? (
          <Link to="/journal" className="cta-button primary">
            {t('landing.start')}
          </Link>
        ) : (
          // Chi non ha un account comincia parlando con Elayra qui: la registrazione arriva quando serve.
          <button type="button" className="cta-button primary" onClick={() => window.dispatchEvent(new Event(GUEST_FOCUS_EVENT))}>
            {t('landing.getStarted')}
          </button>
        )}
      </div>
      {isAuthenticated ? (
        <>
          <div className="landing-content">
            <h1>{t('landing.title')}</h1>
          </div>
          <p className="subtitle landing-subtitle">{t('landing.subtitle')}</p>
        </>
      ) : (
        // Chi visita senza account: le stanze come stelle ed Elayra che si presenta.
        <GuestHome />
      )}
    </main>
  );
}
