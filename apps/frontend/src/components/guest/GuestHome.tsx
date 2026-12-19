import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { takeTrail } from '../../lib/trail';
import { GUEST_STORE } from '../../lib/guestTurns';
import { useTranslation } from '../../i18n/I18nProvider';
import { ApiError, publicPost } from '../../lib/api';
import { splitElayra } from '../molecules/ElayraBubbles';
import { Firefly } from '../fairy/Firefly';
import { CrisisCard } from '../molecules/CrisisCard';
import { GuestAuthBox } from './GuestAuthBox';
import '../fairy/fairy.css';
import '../fairy/fairy-os.css';
import './guest.css';

/**
 * La home di chi visita senza account: lo schermo in ombra, le stanze dell'app come stelle,
 * ed Elayra al centro che si presenta. Si possono scambiare con lei tre messaggi; poi serve il proprio spazio.
 */

export const GUEST_MESSAGES = 3;
/** Il pulsante «Inizia» della home chiede questo evento: porta alla chat da ospite invece che alla registrazione. */
export const GUEST_FOCUS_EVENT = 'elayra:guest-focus';
const STORE = GUEST_STORE;

type Turn = { role: 'user' | 'assistant'; content: string };

/** Le stelle: le stanze dell'app. Lore è l'unica che si apre già adesso. */
// Le stanze che chi arriva vede nel cielo. Tarocchi e Sincronicità non ci sono: li apre Elayra, a chi ha un lato esoterico.
export const GUEST_STARS = ['diary', 'daily-light', 'path', 'collective', 'forge', 'lore'] as const;
type StarKey = (typeof GUEST_STARS)[number];
const STAR_LABEL: Record<StarKey, string> = {
  diary: 'nav.diary',
  'daily-light': 'nav.dailyLight',
  path: 'nav.path',
  collective: 'nav.collective',
  forge: 'nav.forge',
  lore: 'nav.lore',
};

/** Le stanze che si aprono più avanti nel Percorso (le stesse regole del server). */
const STAR_LATER: Partial<Record<StarKey, 'collective' | 'forge'>> = { collective: 'collective', forge: 'forge' };

function readTurns(): Turn[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORE) || '[]');
    return Array.isArray(raw) ? raw.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string') : [];
  } catch {
    return [];
  }
}
function saveTurns(turns: Turn[]) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(turns));
  } catch {
    /* navigazione privata: la conversazione vive solo in questa pagina */
  }
}

/** Dove sta ogni stella, in percentuale dello schermo: su un'ellisse larga, o in un arco in alto sui telefoni. */
function starSpot(i: number, n: number, narrow: boolean): { x: number; y: number } {
  if (narrow) {
    const x = 9 + (82 * i) / (n - 1);
    const y = (i % 2 ? 33 : 21) + 3 * Math.sin(i * 1.7);
    return { x, y };
  }
  const a = (i / n) * Math.PI * 2 - Math.PI / 2 + Math.PI / n;
  return { x: 50 + 42 * Math.cos(a), y: 52 + 36 * Math.sin(a) };
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 720);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 720);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return narrow;
}

export function GuestHome() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const narrow = useNarrow();
  const [turns, setTurns] = useState<Turn[]>(readTurns);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');
  /** Quando si tocca una stella, Elayra la racconta (non conta tra i tre messaggi). */
  const [star, setStar] = useState<StarKey | null>(null);
  /** Se un messaggio fa pensare a un pericolo, i numeri di aiuto restano visibili. */
  const [crisis, setCrisis] = useState(false);
  const [typed, setTyped] = useState(0);
  const [blocked, setBlocked] = useState(() => {
    try {
      return window.localStorage.getItem(`${STORE}-closed`) === '1';
    } catch {
      return false;
    }
  });
  /** Chi scrive da ospite conferma prima di avere almeno 18 anni (regola di Elayra). */
  const [adult, setAdult] = useState(() => {
    try {
      return window.localStorage.getItem(`${STORE}-adult`) === '1';
    } catch {
      return false;
    }
  });
  const [cleared, setCleared] = useState(false);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const adultBox = useRef<HTMLInputElement | null>(null);
  const registerLink = useRef<HTMLButtonElement | null>(null);

  // Lo schermo intero va in ombra, barra in alto compresa.
  useEffect(() => {
    document.documentElement.classList.add('guest-night');
    return () => document.documentElement.classList.remove('guest-night');
  }, []);

  const used = turns.filter((x) => x.role === 'user').length;
  const lastElayra = [...turns].reverse().find((x) => x.role === 'assistant')?.content;
  const lastUser = [...turns].reverse().find((x) => x.role === 'user')?.content;
  const later = star ? STAR_LATER[star] : undefined;
  const opens = later ? t(`guest.opens.${later}`) : t('guest.opensInside');
  const spoken = star ? `${t(`guest.star.${star}`)}${star === 'lore' ? '' : `\n[[pausa]]\n${opens}`}` : lastElayra || t('guest.welcome');
  const parts = useMemo(() => splitElayra(spoken).map((p) => p.text).filter(Boolean), [spoken]);
  const full = parts.join('\n\n');
  const done = typed >= full.length && !thinking;
  /** I messaggi da ospite sono finiti (contati qui o confermati dal server): non si può più inviare. */
  const atLimit = used >= GUEST_MESSAGES || blocked;
  // L'invito a entrare arriva solo quando l'ultima risposta è stata scritta per intero: si legge fino in fondo.
  const limitReached = atLimit && done && !star;

  // Le parole compaiono una lettera alla volta, con una pausa tra un pensiero e l'altro.
  useEffect(() => setTyped(0), [full]);
  useEffect(() => {
    if (thinking || typed >= full.length) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setTyped(full.length);
      return;
    }
    const prev = full[typed - 1] || '';
    const delay = full.slice(typed - 2, typed) === '\n\n' ? 650 : /[.!?…]/.test(prev) ? 220 : /[,;:]/.test(prev) ? 100 : 22;
    const id = window.setTimeout(() => setTyped((n) => n + 1), delay);
    return () => window.clearTimeout(id);
  }, [typed, full, thinking]);

  useEffect(() => {
    if (done && !limitReached) field.current?.focus({ preventScroll: true });
  }, [done, limitReached]);

  // Con il riquadro di accesso aperto, il pulsante fisso «Inizia ora» non serve più e coprirebbe il modulo.
  useEffect(() => {
    document.documentElement.classList.toggle('guest-auth-open', limitReached);
    return () => document.documentElement.classList.remove('guest-auth-open');
  }, [limitReached]);

  // «Inizia»: si va dove si può davvero cominciare. La chat se c'è; prima la conferma dei 18 anni se manca;
  // la registrazione solo quando i messaggi da ospite sono finiti.
  useEffect(() => {
    const go = () => {
      setStar(null);
      const target = limitReached ? registerLink.current : !adult ? adultBox.current : field.current;
      target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      target?.focus({ preventScroll: true });
    };
    window.addEventListener(GUEST_FOCUS_EVENT, go);
    return () => window.removeEventListener(GUEST_FOCUS_EVENT, go);
  }, [limitReached, adult]);

  const send = async () => {
    const content = text.trim();
    if (!content || thinking || atLimit || !adult) return;
    const next: Turn[] = [...turns, { role: 'user', content }];
    setStar(null);
    setText('');
    setError('');
    setTurns(next);
    saveTurns(next);
    setThinking(true);
    try {
      const r = await publicPost<{ content: string; crisis?: string; left?: number }>('/api/guest/chat', { messages: next, trail: takeTrail() });
      if (r.crisis) setCrisis(true);
      if (r.left === 0) {
        // Il server conferma che era l'ultimo: lo si ricorda anche dopo un refresh.
        setBlocked(true);
        try {
          window.localStorage.setItem(`${STORE}-closed`, '1');
        } catch {
          /* niente */
        }
      }
      const after: Turn[] = [...next, { role: 'assistant', content: r.content }];
      setTurns(after);
      saveTurns(after);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'guest_limit') {
        // Il server ha già contato abbastanza messaggi da qui: si passa all'invito a entrare.
        setTurns(turns);
        saveTurns(turns);
        setBlocked(true);
        try {
          window.localStorage.setItem(`${STORE}-closed`, '1');
        } catch {
          /* niente */
        }
      } else {
        // Il messaggio non è arrivato: torna nel campo, così si può riprovare.
        setTurns(turns);
        saveTurns(turns);
        setText(content);
        setError(t('guest.error'));
      }
    } finally {
      setThinking(false);
    }
  };

  const confirmAdult = (on: boolean) => {
    setAdult(on);
    try {
      if (on) window.localStorage.setItem(`${STORE}-adult`, '1');
      else window.localStorage.removeItem(`${STORE}-adult`);
    } catch {
      /* navigazione privata: vale solo per questa pagina */
    }
  };

  /** Cancella la conversazione da questo browser. Il server non la salva; il conteggio dei messaggi resta. */
  const clearChat = () => {
    if (used >= GUEST_MESSAGES) {
      setBlocked(true);
      try {
        window.localStorage.setItem(`${STORE}-closed`, '1');
      } catch {
        /* niente */
      }
    }
    setTurns([]);
    saveTurns([]);
    try {
      window.localStorage.removeItem(STORE);
    } catch {
      /* niente */
    }
    setStar(null);
    setCrisis(false);
    setCleared(true);
  };

  const left = GUEST_MESSAGES - used;
  let shown = typed;
  return (
    <div className="guest-night-scene">
      <svg className="guest-constellation" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {GUEST_STARS.slice(1).map((k, i) => {
          const a = starSpot(i, GUEST_STARS.length, narrow);
          const b = starSpot(i + 1, GUEST_STARS.length, narrow);
          return <line key={k} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
      </svg>
      <nav className="guest-stars" aria-label={t('guest.starsLabel')}>
        {GUEST_STARS.map((k, i) => {
          const p = starSpot(i, GUEST_STARS.length, narrow);
          return (
            <button
              key={k}
              type="button"
              className={`guest-star ${k === 'lore' ? 'is-open' : ''} ${STAR_LATER[k] ? 'is-far' : ''} ${star === k ? 'is-on' : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${(i * 0.37) % 2.4}s` }}
              onClick={() => setStar(k)}
            >
              <span className="guest-star-dot" aria-hidden="true" />
              <span className="guest-star-label">{t(STAR_LABEL[k])}</span>
            </button>
          );
        })}
      </nav>

      <div className="guest-voice">
        {/* La promessa in una frase: chi arriva deve capire in 5 secondi cosa trova qui. */}
        <h1 className="guest-promise">{t('guest.promise')}</h1>
        {/* Prima di scrivere si deve capire che risponde un'IA, non una persona né una terapeuta. */}
        <p className="guest-ai-notice">{t('guest.aiNotice')}</p>
        {crisis && <CrisisCard onClose={() => setCrisis(false)} />}
        <Firefly
          pose={thinking ? 'think' : done ? 'listen' : 'serene'}
          className={`guest-firefly${limitReached ? ' is-leaving' : ''}`}
        />
        {lastUser && !star && <p className="guest-user-line">{lastUser}</p>}
        <div className="guest-words" aria-live="polite">
          {thinking ? (
            <span className="typing-indicator" aria-label="…">
              <span />
              <span />
              <span />
            </span>
          ) : (
            parts.map((p, i) => {
              const visible = p.slice(0, Math.max(0, shown));
              shown -= p.length + 2;
              return visible ? <p key={i}>{visible}</p> : null;
            })
          )}
        </div>
        {star === 'lore' && done && (
          <button type="button" className="guest-gold-button" onClick={() => navigate('/lore')}>
            {t('guest.readLore')}
          </button>
        )}

        {limitReached ? (
          <div className="guest-limit" role="status">
            <p>{t('guest.limit')}</p>
            <GuestAuthBox ref={registerLink} />
          </div>
        ) : (
          <>
          {!adult && (
            <label className="guest-adult">
              <input ref={adultBox} type="checkbox" checked={adult} onChange={(e) => confirmAdult(e.target.checked)} />
              <span>{t('guest.adult')}</span>
            </label>
          )}
          <form
            className={`guest-console ${done ? '' : 'is-waiting'}`}
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {!text && <span className="guest-cursor" aria-hidden="true" />}
            <textarea
              ref={field}
              value={text}
              rows={1}
              aria-label={t('guest.input')}
              onChange={(e) => {
                setText(e.target.value);
                if (star) setStar(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              maxLength={800}
              disabled={thinking || !adult || atLimit}
            />
            <button type="submit" className="guest-send" disabled={!text.trim() || thinking || !adult || atLimit} aria-label={t('guest.send')}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
            </button>
          </form>
          </>
        )}
        {error && <p className="guest-error" role="alert">{error}</p>}
        {!atLimit && used > 0 && (
          <p className="guest-left">{left === 1 ? t('guest.leftOne') : t('guest.left', { n: left })}</p>
        )}
        <p className="guest-privacy">
          {cleared ? t('guest.cleared') : t('guest.privacy')}{' '}
          {turns.length > 0 && (
            <button type="button" className="guest-quiet-link guest-clear" onClick={clearChat}>
              {t('guest.clear')}
            </button>
          )}{' '}
          <Link to="/privacy" className="guest-quiet-link">
            {t('guest.privacyLink')}
          </Link>
        </p>
      </div>
    </div>
  );
}

