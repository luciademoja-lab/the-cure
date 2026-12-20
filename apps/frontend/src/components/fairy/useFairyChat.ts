import { useCallback, useRef, useState } from 'react';
import { ApiError, apiGet, apiPost, ChatMessage, streamChat } from '../../lib/api';
import { takeTrail } from '../../lib/trail';
import { forgetGuestTurns, guestBackGreeting, readGuestTurns } from '../../lib/guestTurns';
import { fairySignals } from './fairySignals';
import type { Nudge } from './ChatNudges';

/** Ciò che la nuvoletta mostra: l'ultima frase della persona e la risposta di Elayra. */
export type FairyBubble = {
  key: number;
  /** Testo grezzo di Elayra, con i segni nascosti (si tolgono quando si mostra). */
  content: string;
  /** Le ultime parole della persona, in piccolo sopra la risposta. */
  userLine?: string;
  kind?: 'error' | 'greeting' | 'limit' | 'nudge';
  /** Il momento della giornata che Elayra sta ricordando (intenzione, chiusura, carte, diario). */
  nudge?: Nudge;
};

type Greet = { kind: 'home' | 'page'; name: string; first: string; home: string; page: string; generic: string; guestBack: string };

/**
 * La conversazione con Elayra, condivisa dalla fata in ogni pagina.
 * La logica è la stessa della vecchia pagina di chat: streaming, recupero dopo un'interruzione di rete,
 * messaggi in più (es. l'invito alla Forgia). Cambia solo come si mostra: una nuvoletta alla volta.
 */
export function useFairyChat() {
  const [bubble, setBubble] = useState<FairyBubble | null>(null);
  const [thinking, setThinking] = useState(false);
  const [streaming, setStreaming] = useState(false);
  /** I numeri di aiuto restano visibili finché la persona non li chiude. */
  const [crisis, setCrisis] = useState(false);
  const keyRef = useRef(0);
  const nextKey = () => ++keyRef.current;

  /** Al risveglio: riprende il filo di oggi o saluta. Al primissimo incontro chiede il nome. */
  const greet = useCallback(async (g: Greet) => {
    let today: ChatMessage[] = [];
    try {
      today = (await apiGet<{ messages: ChatMessage[] }>('/api/chat/history')).messages;
    } catch (e) {
      setBubble({ key: nextKey(), content: e instanceof Error ? e.message : g.generic, kind: 'error' });
      return;
    }
    // Chi ha già una storia qui non riceve la chat da ospite rimasta in questo browser:
    // si importa una sola volta, e solo in un account ancora vuoto.
    if (today.length > 0) forgetGuestTurns();
    const last = today[today.length - 1];
    // Elayra aveva detto qualcosa e la persona non aveva ancora risposto: si riparte da lì.
    if (last?.role === 'assistant' && !fairySignals(last.content).goodbye) {
      const before = today[today.length - 2];
      setBubble({ key: nextKey(), content: last.content, userLine: before?.role === 'user' ? before.content : undefined });
      return;
    }
    if (today.length === 0) {
      const ever = await apiGet<{ messages: ChatMessage[] }>('/api/chat/archive?limit=1').catch(() => null);
      if (ever && ever.messages.length > 0) forgetGuestTurns();
      if (ever && ever.messages.length === 0) {
        // Ha già parlato con Elayra da visitatrice: quella conversazione entra nella chat e si riparte da lì.
        const guest = readGuestTurns();
        if (guest.some((t) => t.role === 'user')) {
          // Il saluto parla la lingua della conversazione da ospite, anche se l'app è in un'altra lingua.
          const greeting = guestBackGreeting(guest, g.name, g.guestBack);
          const done = await apiPost<{ imported: boolean }>('/api/chat/guest-import', { messages: guest, greeting }).catch(() => null);
          if (!done) {
            // Errore recuperabile: la chat da ospite resta qui e si riprova al prossimo ingresso.
            // Niente saluto salvato, così l'account resta vuoto e l'import resta possibile.
            setBubble({ key: nextKey(), content: `[[umore:felice]]\n${greeting}`, kind: 'greeting' });
            return;
          }
          forgetGuestTurns();
          if (done.imported) {
            setBubble({ key: nextKey(), content: `[[umore:felice]]\n${greeting}`, kind: 'greeting' });
            return;
          }
        }
        // Il saluto resta nella conversazione: così Elayra sa di aver chiesto come chiamarla.
        void apiPost('/api/chat/greet', { content: g.first }).catch(() => undefined);
        setBubble({ key: nextKey(), content: `[[umore:felice]]\n${g.first}`, kind: 'greeting' });
        return;
      }
    }
    const text = g.name ? (g.kind === 'home' ? g.home : g.page) : g.generic;
    setBubble({ key: nextKey(), content: `[[umore:serena]]\n${text}`, kind: 'greeting' });
  }, []);

  /** Dopo un'interruzione di rete: se la risposta è già salvata, la si riprende intera. */
  const recoverReply = async (sent: string): Promise<ChatMessage | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      await new Promise((r) => window.setTimeout(r, 1500));
      try {
        const { messages: saved } = await apiGet<{ messages: ChatMessage[] }>('/api/chat/history');
        const lastUser = saved.map((m) => m.role).lastIndexOf('user');
        const reply = saved.slice(lastUser + 1).find((m) => m.role === 'assistant');
        if (lastUser >= 0 && saved[lastUser].content.trim() === sent && reply) return reply;
      } catch {
        /* ancora senza rete: si riprova una volta */
      }
    }
    return null;
  };

  const send = useCallback(async (
    raw: string,
    genericError: string,
    ritual?: { kind: 'morning' | 'evening'; day: string; onSaved: (done: { kind: 'morning' | 'evening'; both: boolean }) => void }
  ) => {
    const content = raw.trim();
    if (!content) return;
    const key = nextKey();
    setBubble({ key, content: '', userLine: content });
    setThinking(true);
    let started = false;
    const update = (fn: (b: FairyBubble) => FairyBubble) => setBubble((b) => (b && b.key === key ? fn(b) : b));
    try {
      // I passi nell'app da quando ha lasciato la chat: partono con questo messaggio e poi si dimenticano.
      const trail = takeTrail();
      await streamChat(content, {
        onDelta: (text) => {
          if (!started) {
            started = true;
            setThinking(false);
            setStreaming(true);
          }
          update((b) => ({ ...b, content: b.content + text }));
        },
        onReset: () => {
          started = false;
          setStreaming(false);
          setThinking(true);
          update((b) => ({ ...b, content: '' }));
        },
        // Un messaggio in più (es. l'invito alla Forgia): arriva dopo, nella stessa nuvoletta.
        onNote: (text) => update((b) => ({ ...b, content: `${b.content}\n[[pausa]]\n${text}` })),
        onRitual: ritual?.onSaved,
        onCrisis: () => setCrisis(true),
        extra: ritual || trail ? { ...(ritual ? { ritual: ritual.kind, day: ritual.day } : {}), ...(trail ? { trail } : {}) } : undefined,
      });
    } catch (e) {
      const recovered = e instanceof ApiError && e.status === 0 ? await recoverReply(content) : null;
      if (recovered) update((b) => ({ ...b, content: recovered.content }));
      else if (e instanceof ApiError && e.status === 429) update((b) => ({ ...b, content: e.message, kind: 'limit' }));
      else update((b) => ({ ...b, content: e instanceof Error ? e.message : genericError, kind: 'error' }));
    } finally {
      setThinking(false);
      setStreaming(false);
    }
  }, []);

  return { bubble, setBubble, thinking, streaming, greet, send, crisis, closeCrisis: () => setCrisis(false) };
}
