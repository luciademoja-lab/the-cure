import { useFairyPoint } from '../lib/fairyFocus';
import { useEffect, useState } from 'react';
import { MorningRitual } from '../components/molecules/MorningRitual';
import { EveningRitual } from '../components/molecules/EveningRitual';
import { ElayraMessageCard } from '../components/molecules/ElayraMessageCard';
import { generateElayraWisdom, generateElayraEncouragement } from '../services/elayraService';
import { useJournalEntries } from '../hooks/useJournalEntries';
import { useTranslation } from '../i18n/I18nProvider';
import { useAuth } from '../contexts/AuthContext';
import { apiGet, apiPost } from '../lib/api';
import { Link } from 'react-router-dom';
import { TarotStar } from '../components/tarot/TarotStar';
import { TarotModal } from '../components/tarot/TarotModal';
import type { TarotReading } from '../components/tarot/tarotTypes';

/** I suggerimenti di Elayra si vedono finché la persona non ha fatto quella pratica almeno una volta. */
const hintKey = (uid: string, kind: string) => `elayra:hint:${uid}:${kind}`;
const markHint = (uid: string | undefined, kind: string) => {
  try {
    if (uid) localStorage.setItem(hintKey(uid, kind), '1');
  } catch {
    /* niente */
  }
};

type RitualKind = 'morning' | 'evening';
type SavedRitual = { kind: RitualKind; day: string; response: string; light_points: number };

/** Il giorno secondo l'orologio di chi usa l'app, come YYYY-MM-DD. */
export function localDay(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function DailyLightPracticePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { entries } = useJournalEntries(user?.id);
  const [elayraMessage, setElayraMessage] = useState(() => generateElayraWisdom(t));
  const [saved, setSaved] = useState<Record<RitualKind, SavedRitual | null>>({ morning: null, evening: null });
  const [error, setError] = useState('');
  const [tarot, setTarot] = useState<{ optOut: boolean; eligible: boolean; reading: TarotReading | null } | null>(null);
  const [tarotStage, setTarotStage] = useState<'idle' | 'star' | 'reading'>('idle');
  const [fromStar, setFromStar] = useState(false);

  const loadTarot = async () => {
    try {
      const state = await apiGet<{ optOut: boolean; eligible: boolean; reading: TarotReading | null }>(`/api/tarot?day=${localDay()}`);
      setTarot(state);
      return state;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    apiGet<{ morning: SavedRitual | null; evening: SavedRitual | null }>(`/api/rituals?day=${localDay()}`)
      .then((data) => {
        if (active) setSaved({ morning: data.morning, evening: data.evening });
        if (active && data.morning && data.evening) void loadTarot();
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : t('chat.error.generic'));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const complete = async (kind: RitualKind, response: string) => {
    const text = (response || '').trim();
    if (!text) {
      setError(t('dailyLight.errors.empty'));
      return;
    }
    setError('');
    try {
      const { ritual } = await apiPost<{ ritual: SavedRitual }>('/api/rituals', { kind, day: localDay(), response: text });
      setSaved((prev) => ({ ...prev, [kind]: ritual }));
      markHint(user?.id, kind);
      // Entrambe le pratiche fatte: arriva la stella della lettura (se la persona la vuole).
      const other = kind === 'morning' ? saved.evening : saved.morning;
      if (other) {
        const state = await loadTarot();
        if (state?.eligible && !state.optOut && !state.reading) setTarotStage('star');
      }
      if (kind === 'morning') setElayraMessage(generateElayraEncouragement(entries.length, t));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    }
  };

  const done = (kind: RitualKind, messageKey: string) => (
    <div className="ritual-complete-message">
      <p>{t(messageKey)}</p>
      <blockquote className="ritual-saved-response">{saved[kind]?.response}</blockquote>
      <p className="ritual-points">{t('dailyLight.points', { points: saved[kind]?.light_points ?? 0 })}</p>
    </div>
  );

  // Niente spiegazioni scritte: la lucina di Elayra va dove serve scrivere, e lo dice lei.
  const hour = new Date().getHours();
  const evening = hour >= 17 || hour < 4;
  const pointAt: 'morning' | 'evening' | 'tarot' | null = !saved.morning && (!evening || saved.evening)
    ? 'morning'
    : !saved.evening
      ? 'evening'
      : tarot?.eligible && !tarot.optOut && !tarot.reading
        ? 'tarot'
        : null;
  useFairyPoint(
    pointAt === 'tarot'
      ? { key: 'daily-light', selector: '.tarot-invite .cta-button.primary', text: t('guide.tarotReady') }
      : pointAt
        ? { key: 'daily-light', selector: `.${pointAt}-ritual .ritual-textarea`, text: t(pointAt === 'morning' ? 'guide.morning' : 'guide.evening') }
        : null
  );

  return (
    <main className="page-shell daily-light-room">
      <section className="daily-practice-header">
        <h1 className="visually-hidden">{t('dailyLight.header')}</h1>
      </section>

      <ElayraMessageCard message={elayraMessage} />

      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}

      {tarot?.eligible && tarotStage === 'idle' && (
        <section className="card tarot-invite">
          {tarot.reading ? (
            <>
              <p>{t('tarot.todayDone')}</p>
              <div className="tarot-invite-actions">
                <button type="button" className="cta-button secondary" onClick={() => {
                    setFromStar(false);
                    setTarotStage('reading');
                  }}>
                  {t('tarot.reread')}
                </button>
                <Link to="/tarot" className="auth-link">
                  {t('tarot.allReadings')}
                </Link>
              </div>
            </>
          ) : tarot.optOut ? (
            <p className="profile-muted">
              {t('tarot.optedOut')} <Link to="/tarot">{t('tarot.allReadings')}</Link>
            </p>
          ) : (
            <>
              <p>{t('tarot.ready')}</p>
              <button type="button" className="cta-button primary" onClick={() => setTarotStage('star')}>
                {t('tarot.receive')}
              </button>
            </>
          )}
        </section>
      )}

      {tarotStage === 'star' && (
        <TarotStar
          onDone={() => {
            setFromStar(true);
            setTarotStage('reading');
          }}
        />
      )}
      {tarotStage === 'reading' && (
        <TarotModal
          day={localDay()}
          fromStar={fromStar}
          onClose={(reading) => {
            setTarotStage('idle');
            setFromStar(false);
            setTarot((prev) => (prev ? { ...prev, reading: reading || prev.reading } : prev));
          }}
          onOptOut={(optOut) => setTarot((prev) => (prev ? { ...prev, optOut } : prev))}
        />
      )}

      <div className="daily-rituals-container">
        {saved.morning ? (
          done('morning', 'dailyLight.morningReady')
        ) : (
          <div className={`ritual-guide ${pointAt === 'morning' ? 'is-lit' : ''}`}>
            <MorningRitual onComplete={(r) => complete('morning', r)} />
          </div>
        )}
        {saved.evening ? (
          done('evening', 'dailyLight.eveningReady')
        ) : (
          <div className={`ritual-guide ${pointAt === 'evening' ? 'is-lit' : ''}`}>
            <EveningRitual onComplete={(r) => complete('evening', r)} />
          </div>
        )}
      </div>
    </main>
  );
}
