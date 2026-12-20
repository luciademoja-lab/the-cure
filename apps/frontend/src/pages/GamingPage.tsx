import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from '../i18n/I18nProvider';
import { useAccount } from '../contexts/AccountContext';
import { apiGet, apiPost } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { localTime, ReminderConfirm, REMINDER_UTC } from './ProfilePage';
import { TodayChat } from '../components/molecules/TodayChat';
import './path.css';

type Ingredient = { key: string; name: string; question: string; done: boolean; milestones: { text: string; at: string }[] };
type Commitment = { id: string; text: string; day: string; status: 'open' | 'done' | 'missed' };
type Path = {
  ingredients: Ingredient[];
  done: number;
  forge: { open: boolean; must: string[]; more: number };
  commitments: { today: Commitment | null; recent: Commitment[]; kept: number };
  practiceDays: number;
};

/** Dove sta ogni ingrediente sul cerchio (gradi, da mezzogiorno in senso orario). */
const angleOf = (i: number, n: number) => (i * 360) / n - 90;

/**
 * Il Percorso: i sette ingredienti di una vita piena (Brian Tracy). Si conquistano con traguardi veri,
 * riconosciuti da Elayra in chat e confermati dalla persona. Al centro la Forgia, che si accende quando ci sono le basi.
 * Sotto, il ritmo di ogni giorno: l'impegno di oggi e i passi delle ultime settimane.
 */
export function GamingPage() {
  const { t, locale } = useTranslation();
  const [path, setPath] = useState<Path | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { account, refresh } = useAccount();
  const [params, setParams] = useSearchParams();
  // Dall'email della sera (?oggi=1) la chat di «Oggi» è già aperta.
  const [talking, setTalking] = useState(params.get('oggi') === '1');
  const closeChat = () => {
    setTalking(false);
    if (params.has('oggi')) {
      params.delete('oggi');
      setParams(params, { replace: true });
    }
  };

  const [confirmCheckin, setConfirmCheckin] = useState(false);
  const { user } = useAuth();
  const setCheckin = async (value: boolean) => {
    setBusy(true);
    try {
      await apiPost('/api/profile', { checkinReminder: value });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  const load = () =>
    apiGet<Path>('/api/progress')
      .then(setPath)
      .catch((e) => setError(e instanceof Error ? e.message : t('chat.error.generic')));

  // Si ricarica anche quando si torna su questa scheda: i traguardi arrivano dalla chat.
  useEffect(() => {
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mark = async (c: Commitment, status: Commitment['status']) => {
    setBusy(true);
    try {
      await apiPost(`/api/commitments/${c.id}`, { status });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setBusy(false);
    }
  };

  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale === 'en' ? 'en-GB' : 'it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
  const open = path?.ingredients.find((i) => i.key === selected) || null;
  const n = path?.ingredients.length || 7;

  return (
    <main className="page-shell path2">
      <header className="path2-head">
        <h1>{t('path2.title')}</h1>
        <p className="path2-lead">{t('path2.lead')}</p>
      </header>

      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
      {!path && !error && <p className="path2-lead">{t('path.loading')}</p>}

      {path && (
        <>
          <section className="path-ring" aria-label={t('path2.ringLabel', { done: path.done })}>
            <svg viewBox="0 0 400 400" aria-hidden="true" className="path-ring-lines">
              <circle cx="200" cy="200" r="150" className="path-ring-orbit" />
              {path.ingredients.map((ing, i) => {
                const a = (angleOf(i, n) * Math.PI) / 180;
                return (
                  <line
                    key={ing.key}
                    x1="200"
                    y1="200"
                    x2={200 + 150 * Math.cos(a)}
                    y2={200 + 150 * Math.sin(a)}
                    className={`path-ring-ray ${ing.done ? 'is-lit' : ''}`}
                  />
                );
              })}
            </svg>
            <div className={`path-ring-center ${path.forge.open ? 'is-open' : ''}`}>
              <span className="path-ring-count">{path.done}</span>
              <span className="path-ring-of">{t('path2.of7')}</span>
            </div>
            {path.ingredients.map((ing, i) => {
              const a = (angleOf(i, n) * Math.PI) / 180;
              return (
                <button
                  key={ing.key}
                  type="button"
                  className={`path-ring-node ${ing.done ? 'is-done' : ''} ${selected === ing.key ? 'is-selected' : ''}`}
                  style={{ left: `${50 + 37.5 * Math.cos(a)}%`, top: `${50 + 37.5 * Math.sin(a)}%` }}
                  onClick={() => setSelected((v) => (v === ing.key ? null : ing.key))}
                  aria-pressed={selected === ing.key}
                  aria-label={`${ing.name}${ing.done ? `, ${t('path2.won')}` : ''}`}
                >
                  <span className="path-ring-dot" aria-hidden="true" />
                  <span className="path-ring-name">{ing.name}</span>
                </button>
              );
            })}
          </section>

          {open && (
            <section className="path2-card path2-ingredient" aria-labelledby="path2-ingredient">
              <button type="button" className="path2-close" onClick={() => setSelected(null)} aria-label={t('fairy.close')}>
                ×
              </button>
              <h2 id="path2-ingredient">{open.name}</h2>
              <p className="path2-question">{open.question}</p>
              {open.milestones.length > 0 ? (
                <ul className="path2-milestones">
                  {open.milestones.map((m) => (
                    <li key={m.at + m.text}>
                      <span>{m.text}</span>
                      <time dateTime={m.at}>{day(m.at.slice(0, 10))}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="path2-muted">{t('path2.notYet')}</p>
              )}
              <Link to="/journal" className="path2-talk">
                {t('path2.talk')}
              </Link>
            </section>
          )}

          <section className="path2-card" aria-labelledby="path2-today">
            <h2 id="path2-today">{t('path2.today')}</h2>
            {path.commitments.today ? (
              <>
                <p className="path2-commitment">{path.commitments.today.text}</p>
                {path.commitments.today.status === 'open' ? (
                  <div className="path2-actions">
                    <button type="button" className="path2-button" disabled={busy} onClick={() => void mark(path.commitments.today!, 'done')}>
                      {t('path2.done')}
                    </button>
                    {!talking && (
                      <button type="button" className="path2-button is-quiet" onClick={() => setTalking(true)}>
                        {t('today.talk')}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="path2-muted" role="status">
                    {t(`path2.status.${path.commitments.today.status}`)}{' '}
                    {/* E15 · Un esito segnato per sbaglio si corregge: torna «da fare». */}
                    <button type="button" className="path2-undo" disabled={busy} onClick={() => void mark(path.commitments.today!, 'open')}>
                      {t('path2.undo')}
                    </button>
                  </p>
                )}
                {path.commitments.today.status === 'open' && account && (
                  <>
                    <label className="today-checkin">
                      <input
                        type="checkbox"
                        checked={Boolean(account.checkinReminder) || confirmCheckin}
                        disabled={busy}
                        onChange={(e) =>
                          // Spunta tolta prima del sì: si chiude la conferma e non si scrive niente.
                          e.target.checked ? setConfirmCheckin(true) : confirmCheckin ? setConfirmCheckin(false) : void setCheckin(false)
                        }
                      />
                      <span>{t('today.checkin')}</span>
                    </label>
                    {/* E18 · Anche da qui: niente email prima di un sì esplicito. */}
                    {confirmCheckin && (
                      <ReminderConfirm
                        email={user?.email || ''}
                        time={localTime(REMINDER_UTC.checkin)}
                        onYes={() => {
                          setConfirmCheckin(false);
                          void setCheckin(true);
                        }}
                        onNo={() => setConfirmCheckin(false)}
                      />
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <p className="path2-muted">{t('path2.noToday')}</p>
                {!talking && (
                  <button type="button" className="path2-talk" onClick={() => setTalking(true)}>
                    {t('path2.choose')}
                  </button>
                )}
              </>
            )}
            {talking && <TodayChat chosen={Boolean(path.commitments.today)} onChanged={() => void load()} onClose={closeChat} />}
            <p className="path2-rhythm">{t('path2.practice', { days: path.practiceDays })}</p>
          </section>

          {path.commitments.recent.length > 0 && (
            <section className="path2-card" aria-labelledby="path2-steps">
              <h2 id="path2-steps">{t('path2.steps')}</h2>
              <p className="path2-muted">{t('path2.kept', { n: path.commitments.kept })}</p>
              <ol className="path2-steps">
                {path.commitments.recent.map((c) => (
                  <li key={c.id} className={`is-${c.status}`}>
                    <span className="path2-step-mark" aria-label={t(`path2.status.${c.status}`)}>
                      {c.status === 'done' ? '●' : c.status === 'missed' ? '○' : '◌'}
                    </span>
                    <span className="path2-step-text">{c.text}</span>
                    <time dateTime={c.day}>{day(c.day)}</time>
                    {c.status !== 'open' && (
                      <button type="button" className="path2-undo" disabled={busy} onClick={() => void mark(c, 'open')} aria-label={t('path2.undoStep', { step: c.text })}>
                        {t('path2.undo')}
                      </button>
                    )}
                    {c.status === 'open' && (
                      <span className="path2-step-ask">
                        <button type="button" disabled={busy} onClick={() => void mark(c, 'done')}>
                          {t('path2.didIt')}
                        </button>
                        <button type="button" disabled={busy} onClick={() => void mark(c, 'missed')}>
                          {t('path2.didnt')}
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className={`path2-card path2-forge ${path.forge.open ? 'is-open' : ''}`} aria-labelledby="path2-forge">
            <h2 id="path2-forge">{t('path2.forge')}</h2>
            {path.forge.open ? (
              <>
                <p>{t('path2.forgeOpen')}</p>
                <Link to="/forge" className="path2-talk">
                  {t('path2.toForge')}
                </Link>
              </>
            ) : (
              <>
                <p>{t('path2.forgeRule')}</p>
                <ul className="path2-forge-list">
                  {['obiettivi', 'conoscenza'].map((k) => {
                    const ing = path.ingredients.find((i) => i.key === k);
                    return (
                      <li key={k} className={ing?.done ? 'is-done' : ''}>
                        {ing?.name}
                      </li>
                    );
                  })}
                  <li className={path.forge.more === 0 && path.done >= 3 ? 'is-done' : ''}>{t('path2.anyOther')}</li>
                </ul>
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}
