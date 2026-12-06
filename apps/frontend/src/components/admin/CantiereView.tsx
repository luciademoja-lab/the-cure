import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiPost } from '../../lib/api';

type Turn = { role: 'user' | 'assistant'; content: string };
const STORE = 'elayra-cantiere-v1';

const read = (): Turn[] => {
  try {
    const v = JSON.parse(window.localStorage.getItem(STORE) || '[]');
    return Array.isArray(v) ? v.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string') : [];
  } catch {
    return [];
  }
};

/**
 * Il cantiere: qui Lumira parla con Elayra del funzionamento dell'app, separato dal percorso personale
 * (niente diario, niente Percorso). La conversazione resta su questo dispositivo, per riprenderla quando vuole.
 */
export function CantiereView() {
  const [turns, setTurns] = useState<Turn[]>(read);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE, JSON.stringify(turns.slice(-80)));
    } catch {
      /* spazio finito: resta in questa pagina */
    }
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [turns]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const next = [...turns, { role: 'user' as const, content: text }];
    setTurns(next);
    setDraft('');
    setBusy(true);
    setError('');
    try {
      const r = await apiPost<{ content: string }>('/api/admin/cantiere', { messages: next });
      setTurns((prev) => [...prev, { role: 'assistant', content: r.content }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Elayra non ha risposto. Riprova.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cantiere" aria-label="Cantiere">
      <p className="cantiere-lead">
        Qui parli con Elayra di come funziona l’app, fuori dal tuo percorso personale: niente diario, niente Percorso. La conversazione resta su questo
        dispositivo e la riprendi quando vuoi.
      </p>
      <div className="cantiere-log" role="log" aria-live="polite">
        {turns.length === 0 && <p className="cantiere-empty">Per esempio: «Come decidi quando proporre un traguardo?»</p>}
        {turns.map((t, i) => (
          <p key={i} className={`cantiere-turn is-${t.role}`}>
            {t.content}
          </p>
        ))}
        {busy && <p className="cantiere-turn is-assistant is-thinking">…</p>}
        <div ref={end} />
      </div>
      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
      <form className="cantiere-form" onSubmit={send}>
        <textarea
          aria-label="Scrivi a Elayra nel cantiere"
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send(e);
          }}
        />
        <div className="cantiere-actions">
          <button type="submit" className="cta-button primary" disabled={busy || !draft.trim()}>
            Invia
          </button>
          {turns.length > 0 && (
            <button type="button" className="cta-button secondary" disabled={busy} onClick={() => setTurns([])}>
              Ricomincia da capo
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
