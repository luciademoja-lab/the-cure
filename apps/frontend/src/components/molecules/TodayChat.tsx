import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { ApiError, apiPost, streamChat } from '../../lib/api';
import { takeTrail } from '../../lib/trail';
import { CrisisCard } from './CrisisCard';
import { ElayraBubbles, splitElayra } from './ElayraBubbles';

type Turn = { key: number; role: 'user' | 'assistant'; content: string; kind?: 'error' };

type Props = {
  /** C'è già l'impegno di oggi: le proposte non diventano pulsanti. */
  chosen: boolean;
  /** Qualcosa nel Percorso è cambiato (impegno scelto, esito segnato): la pagina si ricarica. */
  onChanged: () => void;
  onClose: () => void;
};

/**
 * La chat con Elayra dentro il riquadro «Oggi» del Percorso.
 * Al primo tocco parla lei: rilegge ciò che la persona le ha raccontato e propone tre azioni piccole,
 * oppure, se sa ancora troppo poco, comincia un'indagine. Le proposte sono pulsanti: toccandone una diventa l'impegno di oggi.
 * I messaggi finiscono nella conversazione di sempre, così Elayra se li ricorda anche altrove.
 */
export function TodayChat({ chosen, onChanged, onClose }: Props) {
  const { t } = useTranslation();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [crisis, setCrisis] = useState(false);
  const keyRef = useRef(0);
  const started = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Mentre si parla qui, il suggerimento della fata addormentata non copre il campo di scrittura.
  useEffect(() => {
    document.documentElement.classList.add('today-chat-open');
    return () => document.documentElement.classList.remove('today-chat-open');
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [turns]);

  const talk = async (content: string, kickoff = false) => {
    setBusy(true);
    const key = ++keyRef.current;
    setTurns((all) => [...all, ...(kickoff ? [] : [{ key: key - 0.5, role: 'user' as const, content }]), { key, role: 'assistant', content: '' }]);
    const update = (fn: (c: string) => string, kind?: Turn['kind']) =>
      setTurns((all) => all.map((x) => (x.key === key ? { ...x, content: fn(x.content), ...(kind ? { kind } : {}) } : x)));
    try {
      const trail = takeTrail();
      const reply = await streamChat(content, {
        onDelta: (text) => update((c) => c + text),
        onReset: () => update(() => ''),
        onCrisis: () => setCrisis(true),
        extra: { focus: 'today', ...(kickoff ? { kickoff: true } : {}), ...(trail ? { trail } : {}) },
      });
      const parts = splitElayra(reply);
      if (parts.some((p) => p.commitment) || /\[\[\s*esito\s*:/i.test(reply)) onChanged();
    } catch (e) {
      const text = e instanceof ApiError || e instanceof Error ? e.message : t('chat.error.generic');
      update(() => text, 'error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    // Una volta sola, anche in sviluppo (dove gli effetti partono due volte).
    if (started.current) return;
    started.current = true;
    void talk('', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    void talk(text);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    e.preventDefault();
    submit();
  };

  /** Una proposta toccata: diventa subito l'impegno di oggi, e Elayra lo sa. */
  const choose = async (text: string) => {
    if (busy) return;
    try {
      await apiPost('/api/commitments', { text });
      onChanged();
    } catch {
      /* se non si salva qui, lo salva Elayra con il suo segno */
    }
    void talk(t('today.picked', { text }));
  };

  const last = turns[turns.length - 1];

  return (
    <section className="today-chat" aria-label={t('today.chatLabel')}>
      <button type="button" className="path2-close" onClick={onClose} aria-label={t('fairy.close')}>
        ×
      </button>
      <div className="today-chat-log" aria-live="polite">
        {turns.map((turn) =>
          turn.role === 'user' ? (
            <div key={turn.key} className="chat-message user">
              <p>{turn.content}</p>
            </div>
          ) : turn.kind === 'error' ? (
            <p key={turn.key} className="page-error" role="alert">
              {turn.content}
            </p>
          ) : turn.content ? (
            <div key={turn.key}>
              <ElayraBubbles content={turn.content} live={turn === last && busy} />
              {!(turn === last && busy) &&
                splitElayra(turn.content).map((part, i) =>
                  part.commitment ? (
                    <p key={`c${i}`} className="path-commitment">
                      <span className="path-commitment-label">{t('commitment.today')}</span>
                      <span className="path-commitment-text">{part.commitment}</span>
                    </p>
                  ) : part.proposals && turn === last && !chosen ? (
                    <div key={`p${i}`} className="today-proposals">
                      {part.proposals.map((p) => (
                        <button key={p} type="button" className="today-proposal" disabled={busy} onClick={() => void choose(p)}>
                          {p}
                        </button>
                      ))}
                    </div>
                  ) : null
                )}
            </div>
          ) : (
            <div key={turn.key} className="chat-message assistant thinking">
              <div className="typing-indicator" aria-label={t('journal.chat.thinking')}>
                <span />
                <span />
                <span />
              </div>
            </div>
          )
        )}
        {crisis && <CrisisCard onClose={() => setCrisis(false)} />}
        <div ref={endRef} />
      </div>
      <form className="today-chat-form" onSubmit={submit}>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          rows={2}
          placeholder={t('today.placeholder')}
          aria-label={t('today.placeholder')}
        />
        <button type="submit" className="path2-button" disabled={busy || !draft.trim()}>
          {t('today.send')}
        </button>
      </form>
    </section>
  );
}
