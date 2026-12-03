import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { apiGet } from '../../lib/api';
import { useTranslation } from '../../i18n/I18nProvider';

type Line = { id: string; role: 'user' | 'assistant'; content: string; created_at: string };

const PAGE = 20;

/**
 * La conversazione di prima, dentro la nuvoletta: si carica scorrendo in alto, venti frasi per volta.
 * Prende il posto della pergamena.
 */
export function useBubbleHistory(scroller: React.RefObject<HTMLDivElement | null>) {
  const [lines, setLines] = useState<Line[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const keepFromBottom = useRef<number | null>(null);

  const loadOlder = useCallback(async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    try {
      const oldest = lines[0]?.created_at;
      const q = oldest ? `&before=${encodeURIComponent(oldest)}` : '';
      const data = await apiGet<{ messages: Line[]; hasMore: boolean }>(`/api/chat/archive?limit=${PAGE}${q}`);
      const el = scroller.current;
      keepFromBottom.current = el ? el.scrollHeight - el.scrollTop : null;
      setLines((prev) => [...data.messages, ...prev]);
      setHasMore(data.hasMore);
    } catch {
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }, [loading, hasMore, lines, scroller]);

  // Quando arrivano frasi sopra, la lettura resta ferma dov'era.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || keepFromBottom.current === null) return;
    el.scrollTop = el.scrollHeight - keepFromBottom.current;
    keepFromBottom.current = null;
  }, [lines, scroller]);

  const reset = useCallback(() => {
    setLines([]);
    setHasMore(true);
  }, []);

  /** Gesti che chiedono "di più, sopra": rotella o dito verso il basso quando si è già in cima. */
  const touchY = useRef<number | null>(null);
  const handlers = {
    onWheel: (e: React.WheelEvent) => {
      if (e.deltaY < 0 && (scroller.current?.scrollTop ?? 0) <= 0) void loadOlder();
    },
    onTouchStart: (e: React.TouchEvent) => {
      touchY.current = e.touches[0]?.clientY ?? null;
    },
    onTouchMove: (e: React.TouchEvent) => {
      const start = touchY.current;
      const now = e.touches[0]?.clientY;
      if (start !== null && now !== undefined && now - start > 40 && (scroller.current?.scrollTop ?? 0) <= 0) {
        touchY.current = null;
        void loadOlder();
      }
    },
  };

  return { lines, hasMore, loading, loadOlder, reset, handlers };
}

export function BubbleHistory({
  lines,
  loading,
  hasMore,
  onMore,
  name,
  skip,
}: {
  lines: Line[];
  loading: boolean;
  hasMore: boolean;
  onMore: () => void;
  name: string;
  /** Le frasi già nella nuvoletta: non si ripetono. */
  skip: string[];
}) {
  const { t, locale } = useTranslation();
  const tag = locale === 'it' ? 'it-IT' : 'en-GB';
  const dayOf = (iso: string) => new Date(iso).toLocaleDateString(tag, { weekday: 'long', day: 'numeric', month: 'long' });
  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(tag, { hour: '2-digit', minute: '2-digit' });
  const norm = (s: string) => s.replace(/\[\[[^\]]*\]\]/g, '').replace(/\s+/g, ' ').trim();
  const skipSet = new Set(skip.map(norm));
  const shown = lines.filter((l) => !skipSet.has(norm(l.content)));

  return (
    <div className="bubble-history">
      {hasMore && (
        <button type="button" className="bubble-history-more" onClick={onMore} disabled={loading}>
          {loading ? t('common.loading') : t('fairy.scrollUp')}
        </button>
      )}
      {shown.map((l, i) => {
        const newDay = i === 0 || dayOf(shown[i - 1].created_at) !== dayOf(l.created_at);
        return (
          <div key={l.id}>
            {newDay && <p className="bubble-history-day">{dayOf(l.created_at)}</p>}
            <p className={`bubble-history-line is-${l.role}`}>
              <span className="bubble-history-who">
                {l.role === 'assistant' ? 'Elayra' : name || t('fairy.you')} · {timeOf(l.created_at)}
              </span>
              {norm(l.content)}
            </p>
          </div>
        );
      })}
      {shown.length > 0 && <hr className="bubble-history-now" />}
    </div>
  );
}
