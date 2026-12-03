import { useEffect, useState } from 'react';
import { useTranslation } from '../i18n/I18nProvider';
import { apiGet, apiPost } from '../lib/api';
import { SacredSymbol, symbolForLevel } from '../components/atoms/SacredSymbol';
import { PathGame } from '../components/path-games/PathGame';
import { useAccount } from '../contexts/AccountContext';
import { useAuth } from '../contexts/AuthContext';
import { PathMap } from '../components/path-games/PathMap';
import { useFairyPoint } from '../lib/fairyFocus';

/** I livelli già visti aperti: quelli nuovi si accendono con un'animazione la prima volta. */
const seenKey = (uid: string) => `elayra:path-open:${uid}`;
const readSeen = (uid?: string): number[] => {
  try {
    return uid ? JSON.parse(localStorage.getItem(seenKey(uid)) || '[]') : [];
  } catch {
    return [];
  }
};

type Level = {
  level: number;
  symbol: string;
  name: string;
  threshold: number;
  unlocked: boolean;
  question: string | null;
  response: string;
};

type Progress = {
  lightPoints: number;
  level: number;
  levelName: string;
  nextLevelAt: number | null;
  levels: Level[];
};

/** Il Percorso: i punti luce aprono i livelli, ogni livello consegna una domanda. */
export function GamingPage() {
  const { t } = useTranslation();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [savingLevel, setSavingLevel] = useState<number | null>(null);
  const [savedLevel, setSavedLevel] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [game, setGame] = useState<number | null>(null);
  const { account } = useAccount();
  const { user } = useAuth();
  // I livelli aperti la volta scorsa, letti una volta sola all'apertura della pagina.
  const [seenBefore] = useState(() => readSeen(user?.id));

  useEffect(() => {
    if (!progress || !user?.id) return;
    try {
      localStorage.setItem(seenKey(user.id), JSON.stringify(progress.levels.filter((l) => l.unlocked).map((l) => l.level)));
    } catch {
      /* niente */
    }
  }, [progress, user?.id]);

  // Si ricarica anche quando si torna su questa scheda: i punti arrivano da diario e rituali.
  useEffect(() => {
    let active = true;
    const load = () =>
      apiGet<Progress>('/api/progress')
        .then((data) => {
          if (!active) return;
          setProgress(data);
          // Non sovrascrive ciò che si sta scrivendo.
          setDrafts((prev) => ({ ...Object.fromEntries(data.levels.map((l) => [l.level, l.response])), ...prev }));
        })
        .catch((e) => {
          if (active) setError(e instanceof Error ? e.message : t('chat.error.generic'));
        });
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (level: number) => {
    const response = (drafts[level] || '').trim();
    if (!response) return;
    setSavingLevel(level);
    setSavedLevel(null);
    setError('');
    try {
      await apiPost('/api/progress/reflections', { level, response });
      setSavedLevel(level);
      setProgress((prev) => (prev ? { ...prev, levels: prev.levels.map((l) => (l.level === level ? { ...l, response } : l)) } : prev));
      // Dopo la risposta si apre il giochino del livello.
      setGame(level);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setSavingLevel(null);
    }
  };

  const current = progress?.levels.find((l) => l.level === progress.level);
  const span = progress && progress.nextLevelAt !== null && current ? progress.nextLevelAt - current.threshold : 0;
  const percent =
    progress && current && span > 0 ? Math.min(100, Math.round(((progress.lightPoints - current.threshold) / span) * 100)) : 100;

  const lastLit = progress ? Math.max(1, ...progress.levels.filter((l) => l.unlocked).map((l) => l.level)) : null;
  const open = progress?.levels.find((l) => l.level === selected && l.unlocked) || null;
  // La lucina si posa sull'ultima tappa raggiunta: "sei qui adesso".
  useFairyPoint(
    progress && lastLit && !open
      ? { key: 'path', selector: `[data-path-node="${lastLit}"]`, text: t('path.youAreHere') }
      : null
  );

  return (
    <main className="page-shell path-page">
      <h1 className="visually-hidden">{t('gaming.title')}</h1>

      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}

      {!progress && !error && <p className="path-intro">{t('path.loading')}</p>}

      {progress && (
        <>
          <p className="path-chip" aria-label={t('path.summaryLabel')}>
            <span className="path-chip-points">✦ {progress.lightPoints}</span> {t('path.lightPoints')}
            {progress.nextLevelAt !== null && (
              <span className="path-chip-next"> · {t('path.next', { points: progress.nextLevelAt - progress.lightPoints })}</span>
            )}
          </p>
          <PathMap
            levels={progress.levels.map((l) => ({ level: l.level, name: l.name, unlocked: l.unlocked, answered: Boolean(l.response) }))}
            selected={selected}
            onSelect={(level) => setSelected((v) => (v === level ? null : level))}
          />

          {open && (
            <section className="path-stage" aria-label={`${open.level}. ${open.name}`}>
              <button type="button" className="path-stage-close" onClick={() => setSelected(null)} aria-label={t('fairy.close')}>
                ×
              </button>
              <h2>
                <SacredSymbol kind={symbolForLevel(open.level)} size={24} /> {open.level}. {open.name}
              </h2>
              <p className="path-stage-hint">{t(`path.hint.${open.level}`)}</p>
              {open.question && (
                <>
                  <blockquote className="path-question">{open.question}</blockquote>
                  <textarea
                    className="journal-textarea"
                    rows={3}
                    maxLength={4000}
                    aria-label={open.question}
                    placeholder={t('path.placeholder')}
                    value={drafts[open.level] || ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [open.level]: e.target.value }))}
                  />
                  <div className="path-actions">
                    <button
                      type="button"
                      className="cta-button secondary"
                      onClick={() => save(open.level)}
                      disabled={savingLevel === open.level || !(drafts[open.level] || '').trim()}
                    >
                      {t('path.save')}
                    </button>
                    {savedLevel === open.level && (
                      <span className="path-saved" role="status">
                        {t('path.saved')}
                      </span>
                    )}
                    {open.response && (
                      <button type="button" className="path-play" onClick={() => setGame(open.level)}>
                        {t('games.play')}
                      </button>
                    )}
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}
      {game !== null && progress && (
        <PathGame
          level={game}
          levelName={progress.levels.find((l) => l.level === game)?.name || ''}
          name={account?.nickname || ''}
          response={progress.levels.find((l) => l.level === game)?.response || drafts[game] || ''}
          onClose={() => setGame(null)}
        />
      )}
    </main>
  );
}
