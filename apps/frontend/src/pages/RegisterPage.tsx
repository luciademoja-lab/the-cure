import { FormEvent, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { rememberReferral, useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n/I18nProvider';
import { GoogleButton } from '../components/auth/GoogleButton';
import { AuthFlowError, PASSWORD_RULES } from '../types/auth';
import { Turnstile, TurnstileHandle, TURNSTILE_SITE_KEY } from '../components/auth/Turnstile';
import { useCooldown } from '../lib/useCooldown';

/**
 * Ci si iscrive con Google oppure con email e password.
 * Nome, età, consenso e codice di invito si chiedono dopo, al primo accesso, uguale per tutti.
 */
/**
 * embedded: la stessa pagina dentro la scena dell'ospite (E04). Stessi controlli e stesso flusso;
 * il link all'altra pagina diventa un cambio di riquadro, senza uscire.
 */
export function RegisterPage({ embedded = false, onSwitch }: { embedded?: boolean; onSwitch?: () => void } = {}) {
  const { t } = useTranslation();
  const { register, resendConfirmation, isLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const referralCode = (searchParams.get('ref') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [captcha, setCaptcha] = useState<string | undefined>();
  const turnstile = useRef<TurnstileHandle>(null);
  const cooldown = useCooldown();

  const validate = () => {
    const next: Record<string, string> = {};
    if (!email) next.email = t('auth.register.errors.emailRequired');
    else if (!/\S+@\S+\.\S+/.test(email)) next.email = t('auth.register.errors.emailInvalid');
    // Niente alias con il "+": un indirizzo = un account (evita iscrizioni a raffica sulla stessa casella).
    else if (email.split('@')[0].includes('+')) next.email = t('auth.register.errors.emailPlus');
    if (!password) next.password = t('auth.register.errors.passwordRequired');
    else if (!PASSWORD_RULES.every((r) => r.test(password))) next.password = t('auth.register.errors.passwordRules');
    if (confirm !== password) next.confirm = t('auth.register.errors.passwordMismatch');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!validate()) return;
    const captchaToken = TURNSTILE_SITE_KEY ? captcha || (await turnstile.current?.getToken()) : undefined;
    if (TURNSTILE_SITE_KEY && !captchaToken) return setSubmitError(t('auth.errors.captcha'));
    try {
      if (referralCode) rememberReferral(referralCode);
      const result = await register({ email: email.trim(), password, referralCode: referralCode || undefined, captchaToken });
      if (result.needsEmailConfirmation) {
        setSent(true);
        cooldown.start();
      }
      else navigate('/journal');
    } catch (error) {
      setSubmitError(t(`auth.errors.${error instanceof AuthFlowError ? error.code : 'generic'}`));
      turnstile.current?.reset();
    }
  };

  const resend = async () => {
    if (TURNSTILE_SITE_KEY && !captcha) return;
    setResent('busy');
    try {
      await resendConfirmation(email.trim(), captcha);
      setResent('done');
      cooldown.start();
    } catch {
      setResent('error');
    } finally {
      turnstile.current?.reset();
    }
  };

  if (sent) {
    return (
      <div className={`auth-page${embedded ? ' is-embedded' : ''}`}>
        <div className="auth-container">
          <div className="auth-header">
            <h1>{t('auth.register.title')}</h1>
            <p role="status">{t('auth.register.confirmEmail')}</p>
            <p className="auth-sent-to">
              <strong>{email.trim()}</strong>
            </p>
            <p>{t('auth.register.confirmSpam')}</p>
          </div>
          <Turnstile ref={turnstile} onToken={setCaptcha} />
          <button
            type="button"
            className="auth-button"
            onClick={() => void resend()}
            disabled={resent === 'busy' || cooldown.left > 0 || (!!TURNSTILE_SITE_KEY && !captcha)}
          >
            {cooldown.left > 0 ? t('auth.register.resendIn', { seconds: String(cooldown.left) }) : t('auth.register.resend')}
          </button>
          {resent === 'done' && <p className="auth-note">{t('auth.register.resent')}</p>}
          {resent === 'error' && <div className="error-message submit-error">{t('auth.errors.rate_limit')}</div>}
          <div className="auth-links">
            <p>
              {embedded && onSwitch ? (
                <button type="button" className="auth-link auth-switch" onClick={onSwitch}>
                  {t('auth.register.signin')}
                </button>
                ) : (
                <Link to="/login" className="auth-link">
                  {t('auth.register.signin')}
                </Link>
                )}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`auth-page${embedded ? ' is-embedded' : ''}`}>
      <div className="auth-container">
        <div className="auth-header">
          <h1>{t('auth.register.title')}</h1>
          <p>{t('auth.register.subtitle')}</p>
        </div>

        <form onSubmit={submit} className="auth-form" noValidate>
          <div className="form-group">
            <label htmlFor="email">{t('auth.register.email')}</label>
            <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isLoading} />
            {errors.email && <span className="error-message">{errors.email}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="password">{t('auth.register.password')}</label>
            <input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={isLoading} />
            <ul className="password-rules" aria-label={t('auth.register.rulesLabel')}>
              {PASSWORD_RULES.map((r) => (
                <li key={r.key} className={r.test(password) ? 'ok' : ''}>
                  {t(`auth.register.rule.${r.key}`)}
                </li>
              ))}
            </ul>
            {errors.password && <span className="error-message">{errors.password}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="confirmPassword">{t('auth.register.confirmPassword')}</label>
            <input id="confirmPassword" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={isLoading} />
            {errors.confirm && <span className="error-message">{errors.confirm}</span>}
          </div>
          <Turnstile ref={turnstile} onToken={setCaptcha} />
          {submitError && <div className="error-message submit-error">{submitError}</div>}
          <button type="submit" className="auth-button primary" disabled={isLoading}>
            {isLoading ? t('auth.register.submitLoading') : t('auth.register.submit')}
          </button>
        </form>

        <GoogleButton referralCode={referralCode || undefined} />

        <div className="auth-links">
          <p>
            {t('auth.register.haveAccount')}{' '}
            {embedded && onSwitch ? (
              <button type="button" className="auth-link auth-switch" onClick={onSwitch}>
                {t('auth.register.signin')}
              </button>
              ) : (
              <Link to="/login" className="auth-link">
                {t('auth.register.signin')}
              </Link>
              )}
          </p>
        </div>
      </div>
    </div>
  );
}
