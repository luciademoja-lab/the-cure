import { FormEvent, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useTranslation } from '../../i18n/I18nProvider';

type State =
  | { kind: 'loading' }
  | { kind: 'off' }
  | { kind: 'setup'; factorId: string; qr: string; secret: string }
  | { kind: 'on' };

/** Verifica in due passaggi facoltativa: si attiva qui, dal profilo. */
export function TwoFactorSection() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    supabase.auth.mfa
      .listFactors()
      .then(({ data }) => {
        if (!alive) return;
        setState(data?.totp?.some((f) => f.status === 'verified') ? { kind: 'on' } : { kind: 'off' });
      })
      .catch(() => alive && setState({ kind: 'off' }));
    return () => {
      alive = false;
    };
  }, []);

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      // Toglie eventuali attivazioni lasciate a metà, poi ne crea una nuova.
      for (const f of factors?.all || []) {
        if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Elayra ${new Date().toISOString().slice(0, 10)}`,
      });
      if (enrollError || !data) throw enrollError || new Error('enroll failed');
      setState({ kind: 'setup', factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (state.kind === 'setup') await supabase.auth.mfa.unenroll({ factorId: state.factorId }).catch(() => undefined);
    setCode('');
    setError('');
    setState({ kind: 'off' });
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (state.kind !== 'setup') return;
    if (!/^\d{6}$/.test(code.trim())) return setError(t('mfa.errors.format'));
    setBusy(true);
    setError('');
    try {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: state.factorId, code: code.trim() });
      if (verifyError) throw new Error(t('mfa.errors.wrong'));
      setCode('');
      setState({ kind: 'on' });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('mfa.errors.wrong'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card profile-card" aria-labelledby="profile-2fa">
      <h2 id="profile-2fa">{t('mfa.title')}</h2>
      {state.kind === 'loading' && <p className="profile-muted">{t('mfa.checking')}</p>}

      {state.kind === 'on' && (
        <>
          <p className="profile-consent-status">{t('mfa.profileOn')}</p>
          <p className="profile-muted profile-small">{t('mfa.lostPhone')}</p>
        </>
      )}

      {state.kind === 'off' && (
        <>
          <p className="profile-muted">{t('mfa.profileLead')}</p>
          <p className="profile-consent-status">{t('mfa.profileOff')}</p>
          <button type="button" className="cta-button" disabled={busy} onClick={() => void start()}>
            {t('mfa.profileEnable')}
          </button>
        </>
      )}

      {state.kind === 'setup' && (
        <>
          <ol className="gate-steps">
            <li>{t('mfa.step1')}</li>
            <li>{t('mfa.step2')}</li>
            <li>{t('mfa.step3')}</li>
          </ol>
          <img className="gate-qr" src={state.qr} alt={t('mfa.qrAlt')} width={200} height={200} />
          <p className="gate-secret">
            {t('mfa.manual')} <code>{state.secret}</code>
          </p>
          <form className="profile-form" onSubmit={verify}>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              aria-label={t('mfa.codeLabel')}
              placeholder={t('mfa.codeLabel')}
            />
            <button type="submit" className="cta-button" disabled={busy}>
              {t('mfa.verify')}
            </button>
          </form>
          <button type="button" className="forge-link" onClick={() => void cancel()}>
            {t('mfa.profileCancel')}
          </button>
        </>
      )}

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
