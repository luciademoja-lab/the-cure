import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n/I18nProvider';
import { GoogleButton } from '../components/auth/GoogleButton';
import { AuthFlowError } from '../types/auth';
import { Turnstile, TurnstileHandle, TURNSTILE_SITE_KEY } from '../components/auth/Turnstile';
import { useCooldown } from '../lib/useCooldown';
import { publicCheck } from '../lib/supabase';

/**
 * embedded: la stessa pagina dentro la scena dell'ospite (E04). Stessi controlli e stesso flusso;
 * il link all'altra pagina diventa un cambio di riquadro, senza uscire.
 */
export function LoginPage({ embedded = false, onSwitch }: { embedded?: boolean; onSwitch?: () => void } = {}) {
  const { t } = useTranslation();
  const { login, resendConfirmation, isLoading } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  // Arriva qui con ?sospeso=1 chi è stato disattivato mentre era dentro.
  const [submitError, setSubmitError] = useState(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('sospeso') ? t('auth.errors.banned') : ''
  );
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [nota, setNota] = useState(false);
  const [resent, setResent] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [captcha, setCaptcha] = useState<string | undefined>();
  const turnstile = useRef<TurnstileHandle>(null);
  const cooldown = useCooldown();

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.email) {
      newErrors.email = t('auth.login.errors.emailRequired');
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = t('auth.login.errors.emailInvalid');
    }

    if (!formData.password) {
      newErrors.password = t('auth.login.errors.passwordRequired');
    } else if (formData.password.length < 6) {
      newErrors.password = t('auth.login.errors.passwordTooShort');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setUnconfirmed(false);
    setResent('idle');

    if (!validateForm()) {
      return;
    }
    const captchaToken = TURNSTILE_SITE_KEY ? captcha || (await turnstile.current?.getToken()) : undefined;
    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setSubmitError(t('auth.errors.captcha'));
      return;
    }

    try {
      await login({ ...formData, captchaToken });
      // Subito dentro: il codice si chiede dopo, solo a chi ha attivato la 2FA.
      navigate('/journal');
    } catch (error) {
      const code = error instanceof AuthFlowError ? error.code : 'generic';
      setUnconfirmed(code === 'email_not_confirmed');
      setSubmitError(t(`auth.errors.${code}`));
      turnstile.current?.reset();
      // Un solo indirizzo, scelto da Lumira, riceve un saluto speciale quando prova a entrare.
      if ((await publicCheck<string>('login_note', { p_email: formData.email })) === 'tentativo') setNota(true);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  return (
    <div className={`auth-page${embedded ? ' is-embedded' : ''}`}>
      {nota && (
        <div className="auth-note-backdrop" onClick={() => setNota(false)}>
          <div className="auth-note card" role="dialog" aria-modal="true" aria-labelledby="auth-note-text" onClick={(e) => e.stopPropagation()}>
            <p id="auth-note-text">{t('auth.login.niceTry')}</p>
            <button type="button" className="btn-primary" autoFocus onClick={() => setNota(false)}>
              {t('auth.login.niceTryClose')}
            </button>
          </div>
        </div>
      )}
      <div className="auth-container">
        <div className="auth-header">
          <h1>{t('auth.login.title')}</h1>
          <p>{t('auth.login.subtitle')}</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          <div className="form-group">
            <label htmlFor="email">{t('auth.login.email')}</label>
            <input
              type="email"
              id="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              className={errors.email ? 'error' : ''}
              disabled={isLoading}
            />
            {errors.email && <span className="error-message">{errors.email}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="password">{t('auth.login.password')}</label>
            <input
              type="password"
              id="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              className={errors.password ? 'error' : ''}
              disabled={isLoading}
            />
            {errors.password && <span className="error-message">{errors.password}</span>}
          </div>

          <Turnstile ref={turnstile} onToken={setCaptcha} />
          {submitError && (
            <div className="error-message submit-error">{submitError}</div>
          )}
          {unconfirmed && (
            <>
              <button
                type="button"
                className="auth-button"
                disabled={resent === 'busy' || cooldown.left > 0 || (!!TURNSTILE_SITE_KEY && !captcha)}
                onClick={async () => {
                  setResent('busy');
                  try {
                    await resendConfirmation(formData.email.trim(), captcha);
                    setResent('done');
                    cooldown.start();
                  } catch {
                    setResent('error');
                  } finally {
                    turnstile.current?.reset();
                  }
                }}
              >
                {cooldown.left > 0 ? t('auth.register.resendIn', { seconds: String(cooldown.left) }) : t('auth.register.resend')}
              </button>
              {resent === 'done' && <p className="auth-note">{t('auth.register.resent')}</p>}
              {resent === 'error' && <div className="error-message submit-error">{t('auth.errors.rate_limit')}</div>}
            </>
          )}

          <button
            type="submit"
            className="auth-button primary"
            disabled={isLoading}
          >
            {isLoading ? t('auth.login.submitLoading') : t('auth.login.submit')}
          </button>
        </form>

        <GoogleButton />

        <div className="auth-links">
          <Link to="/forgot-password" className="auth-link">
            {t('auth.login.forgotPassword')}
          </Link>
          <p>
            {t('auth.login.noAccount')}{' '}
            {embedded && onSwitch ? (
              <button type="button" className="auth-link auth-switch" onClick={onSwitch}>
                {t('auth.login.signup')}
              </button>
              ) : (
              <Link to="/register" className="auth-link">
                {t('auth.login.signup')}
              </Link>
              )}
          </p>
        </div>
      </div>
    </div>
  );
}