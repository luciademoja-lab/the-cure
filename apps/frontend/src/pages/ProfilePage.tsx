import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { setTrailEnabled, trailEnabled } from '../lib/trail';
import { useTranslation } from '../i18n/I18nProvider';
import { ApiError, apiPost } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AvatarKind, planOf, useAccount } from '../contexts/AccountContext';
import { UserAvatar } from '../components/atoms/UserAvatar';
import { SacredSymbol } from '../components/atoms/SacredSymbol';
import { TwoFactorSection } from '../components/molecules/TwoFactorSection';

const SYMBOLS: Exclude<AvatarKind, 'image'>[] = ['point', 'circle', 'triangle'];

/** Rimpicciolisce la foto a 320px (quadrata, ritagliata al centro) prima di caricarla. */
async function toSquareWebp(file: File, side = 320): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const crop = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, side, side);
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/webp', 0.86)
  );
}

/** Il codice di invito accanto al nome: un tocco copia il link per invitare qualcuno. */
function ReferralChip({ code }: { code: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/register?ref=${code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* senza appunti il codice resta comunque leggibile */
    }
  };
  return (
    <button type="button" className="profile-referral" onClick={() => void copy()} title={t('profile.referralCopy')}>
      <span className="profile-referral-label">{t('profile.referral')}</span>
      <code>{code}</code>
      <span className="profile-referral-hint" aria-live="polite">
        {copied ? t('profile.referralCopied') : t('profile.referralCopy')}
      </span>
    </button>
  );
}

/**
 * E18 · Gli orari veri dei promemoria: li manda il server alle 7:30 e alle 19:30 UTC (pg_cron).
 * Qui si mostrano nell'ora di chi legge, invece di un orario scritto a mano.
 */
export const REMINDER_UTC = { morning: { h: 7, m: 30 }, checkin: { h: 19, m: 30 } } as const;
export function localTime(at: { h: number; m: number }, now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), at.h, at.m));
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ReminderConfirm({ email, time, onYes, onNo }: { email: string; time: string; onYes: () => void; onNo: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="profile-confirm" role="group" aria-label={t('profile.reminderConfirmLabel')}>
      <p>{t('profile.reminderConfirm', { email, time })}</p>
      <button type="button" className="btn-primary" onClick={onYes}>
        {t('profile.reminderYes')}
      </button>
      <button type="button" className="btn-secondary" onClick={onNo}>
        {t('profile.reminderNo')}
      </button>
    </div>
  );
}

export function ProfilePage() {
  const { t, locale } = useTranslation();
  const { user } = useAuth();
  const { account, refresh } = useAccount();
  const [nickname, setNickname] = useState(account?.nickname || '');
  const [notes, setNotes] = useState(account?.elayraNotes || '');
  const [skyName, setSkyName] = useState(account?.skyName || '');
  // Si decide su questo browser: i passi non lasciano mai il dispositivo se non per arrivare a Elayra.
  const [trailOn, setTrailOn] = useState(trailEnabled);
  const [trailNote, setTrailNote] = useState('');
  // Chi rende privato il profilo dopo aver reclamato una costellazione deve darle un nome.
  const [needSkyName, setNeedSkyName] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ key: string; ok: boolean; text: string } | null>(null);

  if (!account) return null;
  const plan = planOf(account);
  const hasSubscription = Boolean(
    account.subscription && ['active', 'trialing', 'past_due'].includes(account.subscription.status)
  );

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setNotice(null);
    try {
      const text = await fn();
      setNotice({ key, ok: true, text });
      window.dispatchEvent(new Event('elayra:account-changed'));
    } catch (e) {
      setNotice({ key, ok: false, text: e instanceof Error ? e.message : t('chat.error.generic') });
    } finally {
      setBusy(null);
    }
  };

  const saveName = (e: FormEvent) => {
    e.preventDefault();
    void run('name', async () => {
      await apiPost('/api/profile', { nickname });
      await refresh();
      return t('profile.saved');
    });
  };

  const setPublic = (value: boolean, name?: string) =>
    run('sky', async () => {
      try {
        await apiPost('/api/profile', { profilePublic: value, ...(name ? { skyName: name } : {}) });
      } catch (e) {
        if (e instanceof ApiError && e.status === 428) {
          setNeedSkyName(true);
          throw new Error(t('profile.skyNameNeeded'));
        }
        throw e;
      }
      setNeedSkyName(false);
      await refresh();
      return value ? t('profile.publicOn') : t('profile.publicOff');
    });

  /** E18 · Accendere un promemoria chiede una conferma esplicita: niente email prima del sì. */
  const [confirming, setConfirming] = useState<'reminder' | 'checkin' | null>(null);

  const setReminder = (value: boolean) =>
    run('reminder', async () => {
      await apiPost('/api/profile', { morningReminder: value });
      await refresh();
      return value ? t('profile.reminderOn') : t('profile.reminderOff');
    });

  const setCheckin = (value: boolean) =>
    run('checkin', async () => {
      await apiPost('/api/profile', { checkinReminder: value });
      await refresh();
      return value ? t('profile.checkinOn') : t('profile.checkinOff');
    });

  const saveSkyName = (e: FormEvent) => {
    e.preventDefault();
    const name = skyName.trim();
    if (needSkyName) return void setPublic(false, name);
    void run('sky', async () => {
      await apiPost('/api/profile', { skyName: name || null });
      await refresh();
      return t('profile.saved');
    });
  };

  const saveNotes = (e: FormEvent) => {
    e.preventDefault();
    void run('notes', async () => {
      await apiPost('/api/profile', { elayraNotes: notes });
      await refresh();
      return t('profile.notesSaved');
    });
  };

  const chooseSymbol = (kind: Exclude<AvatarKind, 'image'>) =>
    run('avatar', async () => {
      const old = account.avatarKind === 'image' ? account.avatarPath : null;
      await apiPost('/api/profile', { avatarKind: kind });
      if (old) await supabase.storage.from('avatars').remove([old]);
      await refresh();
      return t('profile.saved');
    });

  const uploadPhoto = (file: File | undefined) => {
    if (!file || !user) return;
    void run('avatar', async () => {
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && !file.type.startsWith('image/')) {
        throw new Error(t('profile.photoType'));
      }
      const blob = await toSquareWebp(file);
      const path = `${user.id}/avatar-${Date.now()}.webp`;
      const { error } = await supabase.storage.from('avatars').upload(path, blob, { contentType: 'image/webp' });
      if (error) throw new Error(error.message);
      const old = account.avatarKind === 'image' ? account.avatarPath : null;
      await apiPost('/api/profile', { avatarKind: 'image', avatarPath: path });
      if (old && old !== path) await supabase.storage.from('avatars').remove([old]);
      await refresh();
      return t('profile.saved');
    });
  };

  const changePassword = (e: FormEvent) => {
    e.preventDefault();
    void run('password', async () => {
      if (password.length < 8) throw new Error(t('profile.passwordShort'));
      if (password !== confirm) throw new Error(t('profile.passwordMismatch'));
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error(error.message);
      setPassword('');
      setConfirm('');
      return t('profile.passwordChanged');
    });
  };

  const openPortal = () =>
    run('plan', async () => {
      const { url } = await apiPost<{ url: string }>('/api/billing/portal');
      window.location.assign(url);
      return t('plans.redirect');
    });

  const note = (key: string) =>
    notice?.key === key ? (
      <p className={notice.ok ? 'profile-ok' : 'page-error'} role={notice.ok ? 'status' : 'alert'}>
        {notice.text}
      </p>
    ) : null;

  const renewal = account.subscription?.current_period_end
    ? new Date(account.subscription.current_period_end).toLocaleDateString(locale === 'it' ? 'it-IT' : 'en-GB')
    : null;

  return (
    <main className="page-shell profile-page">
      <header className="profile-head">
        <UserAvatar kind={account.avatarKind} path={account.avatarPath} name={account.nickname} size={88} />
        <div>
          <div className="profile-title">
            <h1>{account.nickname}</h1>
            {account.referralCode && <ReferralChip code={account.referralCode} />}
          </div>
          <p className="profile-email">{user?.email}</p>
        </div>
      </header>

      <section className="card profile-card" aria-labelledby="profile-plan">
        <h2 id="profile-plan">{t('profile.plan')}</h2>
        <p>
          <strong className="profile-plan-name">{plan ? t(`plan.name.${plan.id}`) : null}</strong>
          {renewal && hasSubscription && <span className="profile-muted"> · {t('profile.renews', { date: renewal })}</span>}
        </p>
        <p className="profile-muted">{t('plans.usage', { used: account.usage.used, limit: account.usage.limit })}</p>
        {account.subscription?.sponsored_by && <p className="profile-muted">{t('plans.sponsored')}</p>}
        <div className="profile-actions">
          <Link to="/plans" className="cta-button primary">
            {t('profile.changePlan')}
          </Link>
          {hasSubscription && (
            <button type="button" className="cta-button secondary" disabled={busy !== null} onClick={() => void openPortal()}>
              {t('plans.manage')}
            </button>
          )}
        </div>
        {hasSubscription && <p className="profile-muted profile-small">{t('profile.portalHint')}</p>}
        {note('plan')}
      </section>

      <section className="card profile-card" aria-labelledby="profile-avatar">
        <h2 id="profile-avatar">{t('profile.avatar')}</h2>
        <div className="profile-avatar-choices" role="group" aria-label={t('profile.avatar')}>
          {SYMBOLS.map((kind) => (
            <button
              key={kind}
              type="button"
              className={`profile-avatar-choice ${account.avatarKind === kind ? 'is-selected' : ''}`}
              aria-pressed={account.avatarKind === kind}
              disabled={busy !== null}
              onClick={() => void chooseSymbol(kind)}
            >
              <SacredSymbol kind={kind} size={34} />
              <span>{t(`profile.symbol.${kind}`)}</span>
            </button>
          ))}
          <label className={`profile-avatar-choice profile-upload ${account.avatarKind === 'image' ? 'is-selected' : ''}`}>
            <input
              type="file"
              accept="image/*"
              disabled={busy !== null}
              onChange={(e) => {
                uploadPhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <span className="profile-upload-plus" aria-hidden="true">
              +
            </span>
            <span>{busy === 'avatar' ? t('profile.uploading') : t('profile.photo')}</span>
          </label>
        </div>
        {note('avatar')}
      </section>

      <section className="card profile-card" aria-labelledby="profile-notes">
        <h2 id="profile-notes">{t('profile.notes')}</h2>
        <p className="profile-muted">{t('profile.notesLead')}</p>
        <form onSubmit={saveNotes} className="profile-form profile-form--stack profile-notes-form">
          <textarea
            className="journal-textarea"
            rows={9}
            maxLength={6000}
            value={notes}
            placeholder={t('profile.notesPlaceholder')}
            onChange={(e) => setNotes(e.target.value)}
            aria-label={t('profile.notes')}
          />
          <div className="profile-notes-row">
            <span className="profile-muted profile-small">{notes.length} / 6000</span>
            <button type="submit" className="cta-button secondary" disabled={busy !== null}>
              {t('profile.save')}
            </button>
          </div>
        </form>
        <p className="profile-muted profile-small">{t('profile.notesPrivacy')}</p>
        {note('notes')}
      </section>

      <section className="card profile-card" aria-labelledby="profile-consent">
        <h2 id="profile-consent">{t('consent.title')}</h2>
        <p className="profile-muted">{t('consent.lead')}</p>
        <p className="profile-consent-status">
          {t(account.trainingConsent ? 'consent.statusYes' : account.trainingConsent === false ? 'consent.statusNo' : 'consent.statusNone')}
        </p>
        <button
          type="button"
          className={account.trainingConsent ? 'cta-button secondary' : 'cta-button'}
          disabled={busy !== null}
          onClick={() =>
            void run('consent', async () => {
              const allow = !account.trainingConsent;
              await apiPost('/api/consent/training', { allow, source: 'profile' });
              await refresh();
              return t(allow ? 'consent.savedYes' : 'consent.savedNo');
            })
          }
        >
          {t(account.trainingConsent ? 'consent.revoke' : 'consent.allowShort')}
        </button>
        <p className="profile-muted profile-small">{t('consent.fine')}</p>
        {note('consent')}
      </section>

      <section className="card profile-card" aria-labelledby="profile-name">
        <h2 id="profile-name">{t('profile.name')}</h2>
        <form onSubmit={saveName} className="profile-form">
          <input
            type="text"
            value={nickname}
            minLength={2}
            maxLength={40}
            onChange={(e) => setNickname(e.target.value)}
            aria-label={t('profile.name')}
          />
          <button type="submit" className="cta-button secondary" disabled={busy !== null || nickname.trim().length < 2}>
            {t('profile.save')}
          </button>
        </form>
        {note('name')}
      </section>

      <section className="card profile-card" aria-labelledby="profile-trail">
        <h2 id="profile-trail">{t('profile.trailTitle')}</h2>
        <label className="profile-check">
          <input
            type="checkbox"
            checked={trailOn}
            onChange={(e) => {
              setTrailEnabled(e.target.checked);
              setTrailOn(e.target.checked);
              setTrailNote(e.target.checked ? t('profile.trailOn') : t('profile.trailOff'));
            }}
          />
          <span>{t('profile.trail')}</span>
        </label>
        <p className="profile-muted profile-small">{t('profile.trailHint')}</p>
        {trailNote && (
          <p className="profile-muted profile-small" role="status">
            {trailNote}
          </p>
        )}
      </section>

      <section className="card profile-card" aria-labelledby="profile-reminder">
        <h2 id="profile-reminder">{t('profile.reminderTitle')}</h2>
        <label className="profile-check">
          <input
            type="checkbox"
            checked={Boolean(account.morningReminder) || confirming === 'reminder'}
            disabled={busy !== null}
            onChange={(e) =>
              // Spunta tolta prima del sì: si chiude la conferma e non si scrive niente.
              e.target.checked ? setConfirming('reminder') : confirming === 'reminder' ? setConfirming(null) : void setReminder(false)
            }
          />
          <span>{t('profile.reminder')}</span>
        </label>
        <p className="profile-muted profile-small">{t('profile.reminderAt', { time: localTime(REMINDER_UTC.morning) })}</p>
        <p className="profile-muted profile-small">{t('profile.reminderHint')}</p>
        {confirming === 'reminder' && (
          <ReminderConfirm
            email={user?.email || ''}
            time={localTime(REMINDER_UTC.morning)}
            onYes={() => {
              setConfirming(null);
              void setReminder(true);
            }}
            onNo={() => setConfirming(null)}
          />
        )}
        {note('reminder')}
        <label className="profile-check">
          <input
            type="checkbox"
            checked={Boolean(account.checkinReminder) || confirming === 'checkin'}
            disabled={busy !== null}
            onChange={(e) =>
              e.target.checked ? setConfirming('checkin') : confirming === 'checkin' ? setConfirming(null) : void setCheckin(false)
            }
          />
          <span>{t('profile.checkin')}</span>
        </label>
        <p className="profile-muted profile-small">{t('profile.reminderAt', { time: localTime(REMINDER_UTC.checkin) })}</p>
        <p className="profile-muted profile-small">{t('profile.checkinHint')}</p>
        {confirming === 'checkin' && (
          <ReminderConfirm
            email={user?.email || ''}
            time={localTime(REMINDER_UTC.checkin)}
            onYes={() => {
              setConfirming(null);
              void setCheckin(true);
            }}
            onNo={() => setConfirming(null)}
          />
        )}
        {note('checkin')}
      </section>

      <section className="card profile-card" aria-labelledby="profile-sky">
        <h2 id="profile-sky">{t('profile.publicTitle')}</h2>
        <label className="profile-check">
          <input
            type="checkbox"
            checked={Boolean(account.profilePublic)}
            disabled={busy !== null}
            onChange={(e) => void setPublic(e.target.checked)}
          />
          <span>{t('profile.public')}</span>
        </label>
        <p className="profile-muted profile-small">{t('profile.publicHint')}</p>
        <form onSubmit={saveSkyName} className="profile-form">
          <input
            type="text"
            value={skyName}
            minLength={2}
            maxLength={40}
            onChange={(e) => setSkyName(e.target.value)}
            placeholder={t('profile.skyName')}
            aria-label={t('profile.skyName')}
          />
          <button
            type="submit"
            className={`cta-button ${needSkyName ? 'primary' : 'secondary'}`}
            disabled={busy !== null || (needSkyName && skyName.trim().length < 2)}
          >
            {needSkyName ? t('profile.skyNameApply') : t('profile.save')}
          </button>
        </form>
        <p className="profile-muted profile-small">{t('profile.skyNameHint')}</p>
        {note('sky')}
      </section>

      <TwoFactorSection />

      <section className="card profile-card" aria-labelledby="profile-password">
        <h2 id="profile-password">{t('profile.password')}</h2>
        <form onSubmit={changePassword} className="profile-form profile-form--stack">
          <input
            type="password"
            autoComplete="new-password"
            placeholder={t('profile.newPassword')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label={t('profile.newPassword')}
          />
          <input
            type="password"
            autoComplete="new-password"
            placeholder={t('profile.confirmPassword')}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-label={t('profile.confirmPassword')}
          />
          <button type="submit" className="cta-button secondary" disabled={busy !== null || !password}>
            {t('profile.changePassword')}
          </button>
        </form>
        <p className="profile-muted profile-small">{t('profile.passwordHint')}</p>
        {note('password')}
      </section>
    </main>
  );
}
