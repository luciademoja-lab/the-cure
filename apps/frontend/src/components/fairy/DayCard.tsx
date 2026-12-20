import { useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';
import { useTranslation } from '../../i18n/I18nProvider';
import { TarotSpread, TarotText } from '../tarot/TarotSpread';
import type { TarotReading } from '../tarot/tarotTypes';
import { BookReader, type BookRead, loadBookReads } from '../book/BookReader';
import { isSnoozed, NudgePanel, type Nudge } from './ChatNudges';

type OpenStep = { id: string; text: string; day: string; status: 'open' | 'done' | 'missed' };
type Progress = { commitments: { today: OpenStep | null; recent: OpenStep[] } };

/**
 * E16 · In cima al tuo giorno: il prossimo passo e le cose rimaste in sospeso.
 * Un momento che la persona ha rimandato («Più tardi») non torna qui finché non torna il suo tempo.
 */
export function todayNow(progress: Progress | null, nudges: Nudge[], now = Date.now()) {
  const today = progress?.commitments?.today?.status === 'open' ? progress.commitments.today : null;
  const pending = (progress?.commitments?.recent || []).filter((c) => c.status === 'open' && c.id !== today?.id);
  const next = nudges.find((n) => !isSnoozed(n, now)) ?? null;
  return { today, pending, next };
}

export type PastDay = { day: string; morning: string | null; evening: string | null; tarot: TarotReading | null };

/**
 * Accanto alla fontana: il tuo giorno. Intenzione, chiusura e carte, e le frecce per tornare ai giorni prima.
 * Prende il posto della pagina Tarocchi per rileggere ciò che è stato.
 */
export function DayCard({ refreshKey }: { refreshKey?: unknown }) {
  const { t, locale } = useTranslation();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<PastDay[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [index, setIndex] = useState(0);
  const [readOpen, setReadOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reads, setReads] = useState<BookRead[]>([]);
  const [reading, setReading] = useState<BookRead | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    apiGet<{ days: PastDay[]; hasMore: boolean }>('/api/days')
      .then((r) => {
        setDays(r.days || []);
        setHasMore(Boolean(r.hasMore));
        setIndex(0);
      })
      .catch(() => setDays([]))
      .finally(() => setLoading(false));
    void loadBookReads().then(setReads);
  }, [open, refreshKey]);

  useEffect(() => setReadOpen(false), [index]);

  const [progress, setProgress] = useState<Progress | null>(null);
  const [nudges, setNudges] = useState<Nudge[]>([]);
  useEffect(() => {
    if (!open) return;
    apiGet<Progress>('/api/progress').then(setProgress).catch(() => setProgress(null));
    apiGet<{ nudges: Nudge[] }>('/api/nudges')
      .then((r) => setNudges(r.nudges || []))
      .catch(() => setNudges([]));
  }, [open, refreshKey]);
  const now = todayNow(progress, nudges);

  const older = async () => {
    if (!days) return;
    if (index < days.length - 1) return setIndex(index + 1);
    if (!hasMore || loading) return;
    setLoading(true);
    try {
      const r = await apiGet<{ days: PastDay[]; hasMore: boolean }>(`/api/days?before=${days[days.length - 1].day}`);
      if (r.days?.length) {
        setDays([...days, ...r.days]);
        setIndex(index + 1);
      }
      setHasMore(Boolean(r.hasMore));
    } finally {
      setLoading(false);
    }
  };

  const current = days?.[index];
  const label = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(locale === 'it' ? 'it-IT' : 'en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
  const canOlder = !!days && (index < days.length - 1 || hasMore);

  return (
    <aside className={`day-card ${open ? 'is-open' : ''}`}>
      <button type="button" className="day-card-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={t('dayCard.title')} title={t('dayCard.title')}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <rect x="7" y="3.5" width="11" height="15" rx="1.8" transform="rotate(8 12 11)" />
          <rect x="4.5" y="5" width="11" height="15" rx="1.8" fill="rgba(255,250,240,0.9)" />
          <path d="M10 9.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3Z" />
        </svg>
      </button>

      {open && (
        <div className="day-card-panel" role="region" aria-label={t('dayCard.title')}>
          {(now.today || now.next || now.pending.length > 0) && (
            <section className="day-card-part day-card-now" aria-label={t('dayCard.now')}>
              <h3>{t('dayCard.next')}</h3>
              <p>{now.today ? now.today.text : now.next ? t('dayCard.nextReminder') : t('dayCard.nothingNext')}</p>
              {now.pending.length > 0 && (
                <>
                  <h3>{t('dayCard.pending')}</h3>
                  <ul className="day-card-pending">
                    {now.pending.map((c) => (
                      <li key={c.id}>{c.text}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
          <section className="day-card-part" aria-label={t('nudgePanel.title')}>
            <h3>{t('nudgePanel.title')}</h3>
            {/* Il primo promemoria è già il «prossimo passo» qui sopra, con le sue stesse scelte qui sotto. */}
            <NudgePanel nudges={nudges} />
          </section>
          {loading && !days && <p className="day-card-empty">{t('common.loading')}</p>}
          {days && days.length === 0 && <p className="day-card-empty">{t('dayCard.empty')}</p>}
          {current && (
            <>
              <header className="day-card-head">
                <button type="button" onClick={() => void older()} disabled={!canOlder} aria-label={t('dayCard.older')} title={t('dayCard.older')}>
                  ‹
                </button>
                <h2>{label(current.day)}</h2>
                <button type="button" onClick={() => setIndex(index - 1)} disabled={index === 0} aria-label={t('dayCard.newer')} title={t('dayCard.newer')}>
                  ›
                </button>
              </header>
              <section className="day-card-part">
                <h3>{t('dayCard.morning')}</h3>
                <p>{current.morning || <span className="day-card-missing">{t('dayCard.none')}</span>}</p>
              </section>
              <section className="day-card-part">
                <h3>{t('dayCard.evening')}</h3>
                <p>{current.evening || <span className="day-card-missing">{t('dayCard.none')}</span>}</p>
              </section>
              {current.tarot && (
                <section className="day-card-part">
                  <h3>{t('dayCard.cards')}</h3>
                  <TarotSpread cards={current.tarot.cards} revealed={3} small />
                  <button type="button" className="day-card-read" onClick={() => setReadOpen((r) => !r)}>
                    {readOpen ? t('dayCard.hideReading') : t('dayCard.showReading')}
                  </button>
                  {readOpen && <TarotText text={current.tarot.reading} />}
                </section>
              )}
              {reads.some((r) => r.day === current.day) && (
                <section className="day-card-part">
                  <h3>{t('book.appendix')}</h3>
                  <div className="book-appendices">
                    {reads
                      .filter((r) => r.day === current.day)
                      .map((r) => (
                        <button key={r.slug} type="button" className="book-appendix" onClick={() => setReading(r)}>
                          {r.title}
                        </button>
                      ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}
      {reading && <BookReader slug={reading.slug} day={reading.day} onClose={() => setReading(null)} />}
    </aside>
  );
}
