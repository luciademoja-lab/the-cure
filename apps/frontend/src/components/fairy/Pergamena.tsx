import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiGet } from '../../lib/api';
import { useTranslation } from '../../i18n/I18nProvider';

type Line = { id: string; role: 'user' | 'assistant'; content: string; created_at: string };

const PAGE = 20;

/**
 * La pergamena: tutte le conversazioni con Elayra, come un'unica conversazione.
 * Si aprono le ultime 20 frasi; "Carica messaggi più vecchi" ne aggiunge altre 20 sopra.
 */
export function Pergamena({ onClose, name }: { onClose: () => void; name: string }) {
  const { t, locale } = useTranslation();
  const [lines, setLines] = useState<Line[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const scroller = useRef<HTMLDivElement | null>(null);
  // Per tenere ferma la lettura quando si aggiungono frasi sopra.
  const keepFromBottom = useRef<number | null>(null);

  const load = useCallback(async (before?: string) => {
    setLoading(true);
    setError('');
    try {
      const q = before ? `&before=${encodeURIComponent(before)}` : '';
      const data = await apiGet<{ messages: Line[]; hasMore: boolean }>(`/api/chat/archive?limit=${PAGE}${q}`);
      const el = scroller.current;
      keepFromBottom.current = before && el ? el.scrollHeight - el.scrollTop : null;
      setLines((prev) => (before ? [...data.messages, ...prev] : data.messages));
      setHasMore(data.hasMore);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = keepFromBottom.current !== null ? el.scrollHeight - keepFromBottom.current : el.scrollHeight;
    keepFromBottom.current = null;
  }, [lines]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const dayOf = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === 'it' ? 'it-IT' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(locale === 'it' ? 'it-IT' : 'en-GB', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="pergamena-backdrop" onClick={onClose}>
      <div className="pergamena" role="dialog" aria-modal="true" aria-labelledby="pergamena-title" onClick={(e) => e.stopPropagation()}>
        <div className="pergamena-roll pergamena-roll--top" aria-hidden="true" />
        <header className="pergamena-head">
          <h2 id="pergamena-title">{t('fairy.scrollTitle')}</h2>
          <button type="button" className="pergamena-close" onClick={onClose} aria-label={t('fairy.close')}>
            ×
          </button>
        </header>
        <div className="pergamena-body" ref={scroller}>
          {hasMore && (
            <button type="button" className="pergamena-more" disabled={loading} onClick={() => void load(lines[0]?.created_at)}>
              {loading ? t('common.loading') : t('fairy.loadOlder')}
            </button>
          )}
          {error && <p className="pergamena-error">{error}</p>}
          {!loading && !error && lines.length === 0 && <p className="pergamena-empty">{t('fairy.scrollEmpty')}</p>}
          {lines.map((l, i) => {
            const newDay = i === 0 || dayOf(lines[i - 1].created_at) !== dayOf(l.created_at);
            return (
              <div key={l.id}>
                {newDay && <p className="pergamena-day">{dayOf(l.created_at)}</p>}
                <p className={`pergamena-line pergamena-line--${l.role}`}>
                  <span className="pergamena-who">
                    {l.role === 'assistant' ? 'Elayra' : name || t('fairy.you')}
                    <time className="pergamena-time" dateTime={l.created_at}>
                      {timeOf(l.created_at)}
                    </time>
                  </span>
                  {l.content}
                </p>
              </div>
            );
          })}
        </div>
        <p className="pergamena-foot">{t('chat.midnight')}</p>
        <div className="pergamena-roll pergamena-roll--bottom" aria-hidden="true" />
      </div>
    </div>
  );
}
