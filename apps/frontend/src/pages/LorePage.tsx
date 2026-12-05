import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../i18n/I18nProvider';
import { ApiError, publicGet } from '../lib/api';
import { ChapterBody, type BookChapter } from '../components/book/BookReader';
import { LoreGuide, loreGuideDue } from '../components/book/LoreGuide';
import '../components/book/book.css';
import './lore.css';

/**
 * Lore: Specchio Quantico, il libro da cui è nata Elayra.
 * Tre capitoli si sfogliano liberamente, anche senza account; il resto, finale compreso, dal piano Part time.
 */

type LoreChapter = { slug: string; title: string; open: boolean; free: boolean };
type Lore = { book: string; whole: boolean; signedIn: boolean; chapters: LoreChapter[] };

export function LorePage() {
  const { t, locale } = useTranslation();
  const [lore, setLore] = useState<Lore | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState<string | null>(null);
  const [chapter, setChapter] = useState<BookChapter | null>(null);
  const [loading, setLoading] = useState(false);
  const [lockedAsk, setLockedAsk] = useState<string | null>(null);
  // Il filo per leggere il libro, detto da Elayra: compare entrando, finché non si chiede di non mostrarlo più.
  const [guide, setGuide] = useState(loreGuideDue);

  useEffect(() => {
    let alive = true;
    publicGet<Lore>('/api/lore')
      .then((r) => alive && setLore(r))
      .catch(() => alive && setError(t('lore.error')));
    return () => {
      alive = false;
    };
  }, [t]);

  useEffect(() => {
    if (!reading) {
      setChapter(null);
      return;
    }
    let alive = true;
    setLoading(true);
    publicGet<{ chapter: BookChapter }>(`/api/lore/${reading}`)
      .then((r) => {
        if (!alive) return;
        setChapter(r.chapter);
        window.scrollTo({ top: 0, behavior: 'auto' });
      })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ApiError && e.code === 'plan') setLockedAsk(reading);
        else setError(t('lore.error'));
        setReading(null);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [reading, t]);

  const openOnes = useMemo(() => (lore?.chapters || []).filter((c) => c.open), [lore]);
  const at = openOnes.findIndex((c) => c.slug === reading);
  const prev = at > 0 ? openOnes[at - 1] : null;
  const next = at >= 0 && at < openOnes.length - 1 ? openOnes[at + 1] : null;

  const pick = (c: LoreChapter) => {
    setLockedAsk(null);
    if (c.open) setReading(c.slug);
    else setLockedAsk(c.slug);
  };

  const plansLink = lore?.signedIn ? (
    <Link to="/journal?open=plans" className="lore-cta">
      {t('lore.seePlans')}
    </Link>
  ) : (
    <Link to="/register" className="lore-cta">
      {t('lore.register')}
    </Link>
  );

  if (reading && (chapter || loading)) {
    return (
      <main className="lore-page is-reading">
        <article className="lore-sheet book-reader">
          <div className="book-head">
            <p className="book-name">{lore?.book}</p>
            <button type="button" className="lore-back" onClick={() => setReading(null)}>
              {t('lore.back')}
            </button>
          </div>
          {loading || !chapter ? (
            <p className="lore-status">{t('lore.loading')}</p>
          ) : (
            <>
              <h2>{chapter.title}</h2>
              <div className="book-text">
                <ChapterBody body={chapter.body} />
              </div>
              <nav className="lore-turn" aria-label={t('lore.contents')}>
                {prev ? (
                  <button type="button" onClick={() => setReading(prev.slug)}>
                    ← {prev.title}
                  </button>
                ) : (
                  <span />
                )}
                {next ? (
                  <button type="button" onClick={() => setReading(next.slug)}>
                    {next.title} →
                  </button>
                ) : (
                  <span />
                )}
              </nav>
              {!lore?.whole && (
                <div className="lore-more">
                  <p>{t('lore.lockedNote')}</p>
                  {plansLink}
                </div>
              )}
            </>
          )}
        </article>
      </main>
    );
  }

  return (
    <main className="lore-page">
      <header className="lore-head">
        <p className="lore-kicker">{t('lore.title')}</p>
        <h1>{lore?.book || 'Specchio Quantico — Chi sono io?'}</h1>
        <p className="lore-lead">{t('lore.lead')}</p>
        <p className="lore-sign">— {t('lore.signature')}</p>
        {locale === 'en' && <p className="lore-note">{t('lore.italianOnly')}</p>}
        <div className="lore-links">
          <button type="button" className="lore-nota" onClick={() => setReading('nota')}>
            {t('lore.nota')}
          </button>
          {!guide && (
            <button type="button" className="lore-nota" onClick={() => setGuide(true)}>
              {t('loreGuide.reopen')}
            </button>
          )}
        </div>
      </header>

      {guide && <LoreGuide onClose={() => setGuide(false)} />}

      {error && <p className="lore-status" role="alert">{error}</p>}
      {!lore && !error && <p className="lore-status">{t('lore.loading')}</p>}

      {lore && !lore.whole && (
        // I tre capitoli aperti a tutti vengono prima: sono la porta del libro.
        <section className="lore-start" aria-label={t('lore.free')}>
          <h2>{t('lore.free')}</h2>
          <div className="lore-start-list">
            {lore.chapters
              .filter((c) => c.free)
              .map((c) => (
                <button key={c.slug} type="button" className="lore-start-item" onClick={() => pick(c)}>
                  <span>{c.title}</span>
                </button>
              ))}
          </div>
        </section>
      )}

      {lore && (
        <section className="lore-contents" aria-label={t('lore.contents')}>
          <h2>{t('lore.contents')}</h2>
          <ol>
            {lore.chapters.map((c) => {
              const ending = c.slug === 'chiusura';
              return (
                <li key={c.slug} className={`${c.open ? 'is-open' : 'is-locked'} ${c.free ? 'is-free' : ''}`}>
                  <button type="button" onClick={() => pick(c)} aria-describedby={c.open ? undefined : `lock-${c.slug}`}>
                    <span className="lore-chapter-title">{ending && !c.open ? t('lore.ending') : c.title}</span>
                    {!c.open && (
                      <span className="lore-lock" id={`lock-${c.slug}`}>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                          <rect x="5" y="11" width="14" height="9" rx="2" />
                          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                        </svg>
                        {t('lore.locked')}
                      </span>
                    )}
                  </button>
                  {lockedAsk === c.slug && (
                    <div className="lore-more" role="status">
                      <p>{t('lore.lockedNote')}</p>
                      {plansLink}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </main>
  );
}
