import { Fragment, useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { apiGet, apiPost } from '../../lib/api';
import './book.css';

export type BookChapter = { slug: string; title: string; body: string };
export type BookRead = { slug: string; day: string; title: string };

/** Un capitolo di Specchio Quantico: `## ` apre un titoletto, `✧` è uno stacco, il resto sono paragrafi. */
export function ChapterBody({ body }: { body: string }) {
  const blocks = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <>
      {blocks.map((b, i) => {
        if (b.startsWith('## ')) return <h3 key={i}>{b.slice(3)}</h3>;
        if (/^✧+$/.test(b.replace(/\s/g, ''))) return <p key={i} className="book-sep" aria-hidden="true">✧</p>;
        return (
          <p key={i}>
            {b.split('\n').map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}

/**
 * Il lettore del libro. Con `open` apre (e segna come letto) il capitolo che Elayra ha
 * proposto oggi; senza, rilegge un capitolo già letto, come appendice del diario.
 */
export function BookReader({
  slug,
  day,
  open = false,
  onClose,
}: {
  slug: string;
  day: string;
  open?: boolean;
  onClose: (read?: BookRead) => void;
}) {
  const { t } = useTranslation();
  const [chapter, setChapter] = useState<BookChapter | null>(null);
  const [book, setBook] = useState('');
  const [nota, setNota] = useState<BookChapter | null>(null);
  const [showNota, setShowNota] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = open
      ? apiPost<{ chapter: BookChapter; day: string; book?: string }>(`/api/book/${slug}/open`, { day })
      : apiGet<{ chapter: BookChapter; book?: string }>(`/api/book/${slug}`);
    load
      .then((r) => {
        if (!alive) return;
        setChapter(r.chapter);
        if (r.book) setBook(r.book);
      })
      .catch(() => alive && setError(t('book.error')));
    apiGet<{ chapter: BookChapter; book: string }>('/api/book/nota')
      .then((r) => {
        if (!alive) return;
        setNota(r.chapter);
        setBook((b) => b || r.book);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [slug, day, open, t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const close = () => onClose(chapter ? { slug: chapter.slug, title: chapter.title, day } : undefined);
  const shown = showNota && nota ? nota : chapter;

  return (
    <div className="book-backdrop" role="presentation" onClick={close}>
      <article
        className="book-reader"
        role="dialog"
        aria-modal="true"
        aria-label={shown?.title || t('book.loading')}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="book-head">
          {book && <p className="book-name">{book}</p>}
          <button type="button" className="book-close" onClick={close} aria-label={t('book.close')}>
            ×
          </button>
        </header>
        {error && <p className="book-error">{error}</p>}
        {!error && !shown && <p className="book-loading">{t('book.loading')}</p>}
        {shown && (
          <>
            <h2>{shown.title}</h2>
            {!showNota && <p className="book-gift">{t('book.gift')}</p>}
            <div className="book-text">
              <ChapterBody body={shown.body} />
            </div>
          </>
        )}
        {nota && chapter && (
          <footer className="book-foot">
            <button type="button" className="book-link" onClick={() => setShowNota((v) => !v)}>
              {showNota ? t('book.backToChapter') : t('book.authorNote')}
            </button>
          </footer>
        )}
      </article>
    </div>
  );
}

/** I capitoli letti, per giorno: servono al diario e alla scheda del giorno. */
export async function loadBookReads(): Promise<BookRead[]> {
  try {
    const r = await apiGet<{ reads: BookRead[] }>('/api/book/reads');
    return r.reads || [];
  } catch {
    return [];
  }
}
