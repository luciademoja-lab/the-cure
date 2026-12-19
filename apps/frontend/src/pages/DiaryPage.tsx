import { AnimationEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookReader, type BookRead, loadBookReads } from '../components/book/BookReader';
import { useAuth } from '../contexts/AuthContext';
import { useJournalEntries } from '../hooks/useJournalEntries';
import { useTranslation } from '../i18n/I18nProvider';
import { playPageTurn } from '../lib/pageTurnSound';
import { apiGet, type ChatMessage } from '../lib/api';
import { JournalEntry } from '../types/journal';

/** Quanto dura il gesto di girare pagina: lento, come con un quaderno vero. */
export const TURN_MS = 1300;
const NARROW = '(max-width: 760px)';

type Turn = { dir: 'next' | 'prev'; from: number; to: number };

/**
 * Il Diario: un quaderno aperto, un giorno per ogni doppia pagina, scritto a penna.
 * A sinistra le parole della persona così come le ha scritte, a destra ciò che è emerso secondo Elayra.
 * Sul telefono le due pagine diventano una sola.
 */
/** Le appendici del giorno: i capitoli di Specchio Quantico letti quel giorno. */
/**
 * E11 · L'anteprima di oggi: dice che la conversazione di oggi c'è e che diventerà una pagina,
 * senza anticiparne il contenuto e senza farla sembrare già salvata.
 */
function TodayDraft() {
  const { t } = useTranslation();
  const [said, setSaid] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    apiGet<{ messages: ChatMessage[] }>('/api/chat/history')
      .then((r) => on && setSaid((r.messages ?? []).filter((m) => m.role === 'user').length))
      .catch(() => on && setSaid(null));
    return () => {
      on = false;
    };
  }, []);
  if (!said) return null;
  return (
    <aside className="diary-today-draft" aria-label={t('diary.draft.label')}>
      <p className="diary-today-draft-title">{t('diary.draft.title')}</p>
      <p>{said === 1 ? t('diary.draft.countOne') : t('diary.draft.count', { n: said })}</p>
      <p className="diary-today-draft-note">{t('diary.draft.note')}</p>
    </aside>
  );
}

function Appendices({ reads, onOpen }: { reads: BookRead[]; onOpen: (r: BookRead) => void }) {
  const { t } = useTranslation();
  if (!reads.length) return null;
  return (
    <div className="book-appendices" aria-label={t('book.appendix')}>
      {reads.map((r) => (
        <button key={r.slug} type="button" className="book-appendix" onClick={() => onOpen(r)}>
          {t('book.appendixOpen', { title: r.title })}
        </button>
      ))}
    </div>
  );
}

export function DiaryPage() {
  const { t, locale } = useTranslation();
  const { user } = useAuth();
  const { entries, isLoading, error } = useJournalEntries(user?.id);
  // Dal giorno più vecchio al più recente, come in un quaderno; si apre sull'ultima pagina.
  const pages = [...entries].sort((a, b) => pageDate(a).localeCompare(pageDate(b)));
  const [index, setIndex] = useState<number | null>(null);
  const [turn, setTurn] = useState<Turn | null>(null);
  const narrow = useMedia(NARROW);
  const [reads, setReads] = useState<BookRead[]>([]);
  const [reading, setReading] = useState<BookRead | null>(null);
  useEffect(() => {
    if (user) void loadBookReads().then(setReads);
  }, [user]);
  const readsOf = (e: JournalEntry) => reads.filter((r) => r.day === pageDate(e));
  const touchX = useRef<number | null>(null);
  const doneTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (index === null && pages.length) setIndex(pages.length - 1);
  }, [pages.length, index]);

  useEffect(() => () => window.clearTimeout(doneTimer.current), []);

  const finish = useCallback(() => {
    window.clearTimeout(doneTimer.current);
    setTurn((current) => {
      if (current) setIndex(current.to);
      return null;
    });
  }, []);

  const go = useCallback(
    (dir: 'next' | 'prev') => {
      if (index === null || turn) return;
      const to = dir === 'next' ? index + 1 : index - 1;
      if (to < 0 || to >= pages.length) return;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        setIndex(to);
        return;
      }
      playPageTurn(TURN_MS);
      setTurn({ dir, from: index, to });
      // Se l'animazione non avvisa della fine (scheda in background), la pagina si posa comunque.
      doneTimer.current = window.setTimeout(finish, TURN_MS + 200);
    },
    [index, pages.length, turn, finish]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go('next');
      if (e.key === 'ArrowLeft') go('prev');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const tag = locale === 'it' ? 'it-IT' : 'en-GB';
  const dateLabel = (e: JournalEntry) =>
    new Date(`${pageDate(e)}T12:00:00Z`).toLocaleDateString(tag, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

  const words = (e: JournalEntry) => (
    <>
      <header className="diary-date">{dateLabel(e)}</header>
      <div className="diary-words">
        {(e.userWords?.length ? e.userWords : [e.content]).map((w, i) => (
          <p key={i}>{w}</p>
        ))}
      </div>
    </>
  );

  const emerged = (e: JournalEntry) => (
    <>
      {e.userWords?.length && e.content ? (
        <section className="diary-emerged">
          <h2>{t('diary.emerged')}</h2>
          <p>{e.content}</p>
          <p className="diary-sign">— Elayra</p>
          {/* E19 · Le parole a sinistra sono sue; questa è una lettura di Elayra, e la persona la può correggere. */}
          <p className="diary-reading-note">
            {t('diary.readingNote')}{' '}
            <Link to="/profile" className="diary-reading-link">
              {t('diary.readingLink')}
            </Link>
          </p>
        </section>
      ) : null}
      <footer className="diary-meta">
        <span>{t('diary.mood', { mood: e.mood })}</span>
        <span>{t(`diary.energy.${e.energy}`)}</span>
        {e.lightPointsEarned ? <span>{t('diary.points', { points: e.lightPointsEarned })}</span> : null}
      </footer>
      <Appendices reads={readsOf(e)} onOpen={setReading} />
    </>
  );

  const page = (side: 'left' | 'right' | 'single', content: ReactNode, key?: string) => (
    <div key={key} className={`diary-sheet diary-sheet--${side}`}>
      <div className="diary-sheet-inner">{content}</div>
    </div>
  );

  const at = (i: number) => pages[i];
  const onLeafEnd = (e: AnimationEvent) => {
    if (e.target === e.currentTarget) finish();
  };

  let spread: ReactNode = null;
  if (index !== null && pages[index]) {
    if (narrow) {
      // Una pagina sola: avanti, la pagina se ne va a sinistra; indietro, la precedente torna sopra.
      const base = turn ? (turn.dir === 'next' ? at(turn.to) : at(turn.from)) : at(index);
      const leafFront = turn ? (turn.dir === 'next' ? at(turn.from) : at(turn.to)) : null;
      spread = (
        <div className="diary-spread is-single">
          {page('single', <>{words(base)}{emerged(base)}</>, 'base')}
          {turn && leafFront && (
            <div className={`diary-leaf diary-leaf--single diary-leaf--${turn.dir}`} onAnimationEnd={onLeafEnd}>
              <div className="diary-leaf-face is-front">{page('single', <>{words(leafFront)}{emerged(leafFront)}</>)}</div>
              <div className="diary-leaf-face is-back">{page('single', null)}</div>
            </div>
          )}
        </div>
      );
    } else {
      // Due pagine: la pagina che gira ha davanti il giorno di adesso e sul retro quello nuovo.
      const leftEntry = turn ? at(turn.dir === 'next' ? turn.from : turn.to) : at(index);
      const rightEntry = turn ? at(turn.dir === 'next' ? turn.to : turn.from) : at(index);
      spread = (
        <div className="diary-spread">
          {page('left', words(leftEntry), 'left')}
          {page('right', emerged(rightEntry), 'right')}
          {turn && (
            <div className={`diary-leaf diary-leaf--${turn.dir}`} onAnimationEnd={onLeafEnd}>
              <div className="diary-leaf-face is-front">
                {turn.dir === 'next' ? page('right', emerged(at(turn.from))) : page('left', words(at(turn.from)))}
              </div>
              <div className="diary-leaf-face is-back">
                {turn.dir === 'next' ? page('left', words(at(turn.to))) : page('right', emerged(at(turn.to)))}
              </div>
            </div>
          )}
        </div>
      );
    }
  }

  const shownIndex = turn ? turn.to : index ?? 0;

  // E12 · Aprire il Diario a una data scritta dalla persona. Se quel giorno non c'è, lo si dice
  // e si offrono i giorni veri più vicini: niente pagine inventate.
  const [wanted, setWanted] = useState('');
  const [missing, setMissing] = useState<{ day: string; before: number | null; after: number | null } | null>(null);
  const openDay = (day: string) => {
    if (!day || turn) return;
    const found = pages.findIndex((p) => pageDate(p) === day);
    if (found >= 0) {
      setMissing(null);
      setIndex(found);
      return;
    }
    let before: number | null = null;
    let after: number | null = null;
    pages.forEach((p, i) => {
      if (pageDate(p) < day) before = i;
      else if (after === null && pageDate(p) > day) after = i;
    });
    setMissing({ day, before, after });
  };
  const jump = (i: number) => {
    setMissing(null);
    setIndex(i);
  };

  return (
    <main className="page-shell diary-page">
      {reading && <BookReader slug={reading.slug} day={reading.day} onClose={() => setReading(null)} />}
      <h1>{t('nav.diary')}</h1>
      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
      {!isLoading && !error && pages.length === 0 && <p className="diary-empty">{t('diary.empty')}</p>}
      {!isLoading && !error && <TodayDraft />}

      {spread && (
        <div
          className="diary-book"
          aria-live="polite"
          aria-label={index !== null && pages[index] ? dateLabel(pages[index]) : undefined}
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (dx < -50) go('next');
            if (dx > 50) go('prev');
          }}
        >
          {spread}

          <form
            className="diary-goto"
            onSubmit={(e) => {
              e.preventDefault();
              openDay(wanted);
            }}
          >
            <label htmlFor="diary-goto-day">{t('diary.goto.label')}</label>
            <input id="diary-goto-day" type="date" value={wanted} onChange={(e) => setWanted(e.target.value)} />
            <button type="submit" disabled={!wanted}>
              {t('diary.goto.open')}
            </button>
          </form>
          {missing && (
            <div className="diary-goto-missing" role="status">
              <p>{t('diary.goto.none', { day: new Date(`${missing.day}T12:00:00Z`).toLocaleDateString(tag, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) })}</p>
              {missing.before !== null && (
                <button type="button" onClick={() => jump(missing.before!)}>
                  {t('diary.goto.before', { day: dateLabel(pages[missing.before]) })}
                </button>
              )}
              {missing.after !== null && (
                <button type="button" onClick={() => jump(missing.after!)}>
                  {t('diary.goto.after', { day: dateLabel(pages[missing.after]) })}
                </button>
              )}
              <button type="button" onClick={() => jump(pages.length - 1)}>
                {t('diary.goto.latest')}
              </button>
            </div>
          )}
          <nav className="diary-nav" aria-label={t('diary.navLabel')}>
            <button type="button" onClick={() => go('prev')} disabled={index === 0 || !!turn} aria-label={t('diary.prev')}>
              ‹
            </button>
            <span>
              {shownIndex + 1} / {pages.length}
            </span>
            <button
              type="button"
              onClick={() => go('next')}
              disabled={index === pages.length - 1 || !!turn}
              aria-label={t('diary.next')}
            >
              ›
            </button>
          </nav>
        </div>
      )}
    </main>
  );
}

function useMedia(query: string): boolean {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [query]);
  return matches;
}

/** Il giorno della pagina: quello scritto dal server o, per le pagine vecchie, la data di salvataggio. */
function pageDate(e: JournalEntry): string {
  return e.day || new Date(e.timestamp).toISOString().slice(0, 10);
}
