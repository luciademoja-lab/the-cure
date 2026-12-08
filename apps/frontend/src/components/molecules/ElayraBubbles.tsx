import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../../i18n/I18nProvider';
import { pageByKey } from '../../lib/discovery';
import { ConsentAsk } from './ConsentAsk';

/** Pausa tra due messaggi di Elayra, mentre si vedono i puntini di "sta scrivendo". */
const PAUSE_MS = 1100;

export type ElayraPart = {
  text: string;
  pages: string[];
  consent?: boolean;
  chapters?: string[];
  /** Un giochino da aprire sopra la chat ([[gioco:chiave|frase]]). */
  games?: { key: string; text: string }[];
  /** Un traguardo vero che Elayra riconosce: la persona decide se segnarlo nel Percorso. */
  milestone?: { ingredient: string; text: string };
  /** L'impegno di oggi, appena scelto. */
  commitment?: string;
  /** Le azioni che Elayra propone per oggi, nel Percorso: diventano pulsanti. */
  proposals?: string[];
  /** Una conversazione difficile da provare: Elayra entra nella parte (con il titolo della scena) o ne esce. */
  scene?: { start?: string; end?: boolean };
};

/**
 * Elayra può mandare più messaggi di fila (separati da [[pausa]]) e mettere sotto un messaggio
 * il pulsante di una pagina ([[pagina:chiave]]). Qui il testo grezzo diventa bolle e pulsanti.
 */
export function splitElayra(content: string): ElayraPart[] {
  return content
    .split(/\s*\[\[pausa\]\]\s*/)
    .map((piece) => {
      const pages: string[] = [];
      const chapters: string[] = [];
      let consent = false;
      const games: { key: string; text: string }[] = [];
      let milestone: ElayraPart['milestone'];
      let commitment: string | undefined;
      const proposals: string[] = [];
      const scene: NonNullable<ElayraPart['scene']> = {};
      const text = piece
        .replace(/\[\[\s*consenso\s*\]\]/gi, () => {
          consent = true;
          return '';
        })
        // Segni per il feedback sull'app e per la fata (umore, saluto, nome): non si vedono.
        .replace(/\[\[\s*(?:ascolto|nota|saluto|esoterico|libro)\s*\]\]/gi, '')
        .replace(/\[\[\s*esito\s*:[^\]]*\]\]/gi, '')
        // Il Percorso: traguardo da confermare, impegno di oggi, strumento da provare.
        .replace(/\[\[\s*traguardo\s*:\s*([a-z]+)\s*\|\s*([^\]]+?)\s*\]\]/gi, (_m, ingredient: string, what: string) => {
          if (!milestone) milestone = { ingredient: ingredient.toLowerCase(), text: what.trim() };
          return '';
        })
        .replace(/\[\[\s*impegno\s*:\s*([^\]]+?)\s*\]\]/gi, (_m, what: string) => {
          commitment = what.trim();
          return '';
        })
        .replace(/\n?[ \t]*\[\[\s*proposta\s*:\s*([^\]]+?)\s*\]\]/gi, (_m, what: string) => {
          const p = what.trim();
          if (p && proposals.length < 3 && !proposals.includes(p)) proposals.push(p);
          return '';
        })
        .replace(/\[\[\s*scena\s*:\s*([^\]]+?)\s*\]\]/gi, (_m, title: string) => {
          scene.start = title.trim();
          return '';
        })
        .replace(/\[\[\s*fine\s+scena\s*\]\]/gi, () => {
          scene.end = true;
          return '';
        })
        .replace(/\[\[\s*gioco\s*:\s*([a-z]+)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi, (_m, key: string, what?: string) => {
          if (!games.some((g) => g.key === key.toLowerCase())) games.push({ key: key.toLowerCase(), text: (what || '').trim() });
          return '';
        })
        .replace(/\[\[\s*(?:umore|nome)\s*:[^\]]*\]\]/gi, '')
        // Un capitolo di Specchio Quantico proposto da Elayra: diventa il pulsante per leggerlo.
        .replace(/\[\[\s*(?:capitolo|chapter)\s*:\s*([a-z0-9-]+)\s*\]\]/gi, (_m, slug: string) => {
          if (!chapters.includes(slug)) chapters.push(slug.toLowerCase());
          return '';
        })
        .replace(/\[\[\s*(?:pagina|page)\s*:\s*([^\]]+?)\s*\]\]/gi, (_m, key: string) => {
          const page = pageByKey(key);
          if (page && !pages.includes(page.key)) pages.push(page.key);
          return '';
        })
        // Un marcatore ancora a metà mentre arriva il testo non si mostra.
        .replace(/\[\[[^\]]*\]?$/, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      const part: ElayraPart = consent ? { text, pages, consent } : { text, pages };
      if (chapters.length) part.chapters = chapters;
      if (games.length) part.games = games;
      if (milestone) part.milestone = milestone;
      if (commitment) part.commitment = commitment;
      if (proposals.length) part.proposals = proposals;
      if (scene.start || scene.end) part.scene = scene;
      return part;
    })
    .filter((p) => p.text || p.pages.length || p.consent || p.chapters?.length || p.games?.length || p.milestone || p.commitment || p.proposals?.length || p.scene);
}

/** Testo leggibile, senza marcatori (per la voce e per copiare). */
export const plainElayra = (content: string) =>
  splitElayra(content)
    .map((p) => p.text)
    .join('\n\n');

type Props = {
  content: string;
  /** true mentre il messaggio arriva: le bolle compaiono una alla volta. */
  live?: boolean;
  className?: string;
};

export function ElayraBubbles({ content, live = false, className = '' }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const parts = splitElayra(content);
  // Un messaggio della cronologia si mostra tutto; uno nuovo una bolla alla volta.
  const [shown, setShown] = useState(live ? 1 : parts.length);
  const wasLive = useRef(live);
  if (live) wasLive.current = true;

  useEffect(() => {
    if (!wasLive.current) {
      setShown(parts.length);
      return;
    }
    if (shown >= parts.length) return;
    const timer = window.setTimeout(() => setShown((n) => n + 1), PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [parts.length, shown]);

  const visible = parts.slice(0, Math.max(1, shown));
  const waiting = shown < parts.length;

  return (
    <>
      {visible.map((part, i) => (
        <div key={i} className={`chat-message assistant ${className} ${wasLive.current && i > 0 ? 'is-arriving' : ''}`}>
          {part.text && <p>{part.text}</p>}
          {part.consent && <ConsentAsk />}
          {part.pages.length > 0 && (
            <div className="chat-page-buttons">
              {part.pages.map((key) => {
                const page = pageByKey(key);
                if (!page) return null;
                return (
                  <button key={key} type="button" className="chat-page-button" onClick={() => navigate(page.path)}>
                    {t('guide.open', { page: t(page.label) })}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {waiting && (
        <div className="chat-message assistant thinking">
          <div className="typing-indicator" aria-label={t('journal.chat.thinking')}>
            <span />
            <span />
            <span />
          </div>
        </div>
      )}
    </>
  );
}
