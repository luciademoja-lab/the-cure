import { forwardRef, useState } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { LoginPage } from '../../pages/LoginPage';
import { RegisterPage } from '../../pages/RegisterPage';
import { Firefly } from '../fairy/Firefly';

/**
 * E04 · Il riquadro «Accedi / Crea account» sotto la chat da ospite, nella stessa scena.
 * Riusa le pagine di accesso e registrazione così come sono (stessi controlli, captcha, regole):
 * le credenziali restano nei loro campi e non passano mai dalla chat né dal modello.
 */
export const GuestAuthBox = forwardRef<HTMLButtonElement>(function GuestAuthBox(_props, firstRef) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  return (
    <section className="guest-auth" aria-label={t('guest.authLabel')}>
      {/* E05 · La lucina scende fin qui e lo dice: decorazione, il modulo funziona anche senza. */}
      <div className="guest-auth-guide">
        <Firefly pose="listen" className="guest-auth-firefly" />
        <p className="guest-auth-whisper">{t('guest.whoAreYou')}</p>
      </div>
      <div className="guest-auth-tabs" role="tablist">
        <button
          ref={firstRef}
          type="button"
          role="tab"
          aria-selected={mode === 'register'}
          className={mode === 'register' ? 'guest-gold-button' : 'guest-quiet-link'}
          onClick={() => setMode('register')}
        >
          {t('guest.register')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          className={mode === 'login' ? 'guest-gold-button' : 'guest-quiet-link'}
          onClick={() => setMode('login')}
        >
          {t('guest.login')}
        </button>
      </div>
      <div className="guest-auth-form" role="tabpanel">
        {mode === 'register' ? (
          <RegisterPage embedded onSwitch={() => setMode('login')} />
        ) : (
          <LoginPage embedded onSwitch={() => setMode('register')} />
        )}
      </div>
    </section>
  );
});
