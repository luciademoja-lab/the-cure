import { CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { AccountContext } from '../../contexts/AccountContext';
import { useTranslation } from '../../i18n/I18nProvider';
import { setFairyGate, useFairyGate } from '../../lib/fairyGate';
import { apiGet, apiPost } from '../../lib/api';
import { TarotStar } from '../tarot/TarotStar';
import { TarotModal } from '../tarot/TarotModal';
import type { Account } from '../../contexts/AccountContext';
import { markDiscovered, pageByKey, useDiscovery, lockedLevel, useLevels } from '../../lib/discovery';
import { splitElayra } from '../molecules/ElayraBubbles';
import { ConsentAsk } from '../molecules/ConsentAsk';
import { PathInChat } from '../molecules/PathInChat';
import { PathGame, TOOL_LEVEL, type ToolKey } from '../path-games/PathGame';
import { TextArea } from '../atoms/TextArea';
import { DictationButton } from '../atoms/DictationButton';
import { appendDictated } from '../../hooks/useDictation';
import { CrisisCard } from '../molecules/CrisisCard';
import { Firefly } from './Firefly';
import { FountainScene, fountainLayout } from './FountainScene';
import { FairyPose, fairySignals } from './fairySignals';
import { useFairyChat } from './useFairyChat';
import { BubbleHistory, useBubbleHistory } from './BubbleHistory';
import { useFairyFocusState } from '../../lib/fairyFocus';
import { turnOff, type Nudge, useNudges } from './ChatNudges';
import { HomeOrbit, isRoom, orbitItems, RoomModal } from './HomeOrbit';
import { DayCard } from './DayCard';
import { NextStep } from './NextStep';
import { BookReader } from '../book/BookReader';
import { TreasureChest } from './TreasureChest';
import './fairy.css';
import './fairy-os.css';

/** La "casa" di Elayra: la fontana, dove si arriva dopo l'accesso. */
export const FAIRY_HOME = '/journal';
/** Pagine dove la lucciola non c'è: solo quelle per entrare. */
const HINT_KEY = 'elayra.sleepHint.hidden';
function readHintHidden() {
  try {
    return window.localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}
function writeHintHidden() {
  try {
    window.localStorage.setItem(HINT_KEY, '1');
  } catch {
    /* niente storage: resta nascosto solo per questa visita */
  }
}

/** Il giorno secondo l'orologio di chi usa l'app, come YYYY-MM-DD (come la pagina Daily Light). */
function localDayString(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Elayra sta ancora pensando o non ha ancora detto niente. */
function waitingNow(chat: { thinking: boolean; streaming: boolean }, bubble: { content: string } | null, fullLength: number): boolean {
  return chat.thinking || (!!bubble && fullLength === 0 && chat.streaming);
}

const NO_FAIRY = ['/login', '/register', '/forgot-password', '/reset-password'];

const WAKE_DELAY_MS = 2000;
const STRETCH_MS = 1400;
const WAVE_MS = 2300;
const YOGI_AFTER_MS = 1600;

type Phase = 'asleep' | 'waking' | 'awake' | 'leaving';

function useViewport() {
  const read = () => ({
    w: typeof window === 'undefined' ? 1280 : window.innerWidth,
    h: typeof window === 'undefined' ? 800 : window.innerHeight,
    nav: (typeof document !== 'undefined' && document.querySelector('.navbar')?.getBoundingClientRect().height) || 64,
  });
  const [vp, setVp] = useState(read);
  useLayoutEffect(() => {
    const on = () => setVp(read());
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Elayra come fata: sempre presente, addormentata in un angolo di ogni pagina.
 * Dopo l'accesso dorme sulla fontana e dopo un paio di secondi si sveglia e saluta.
 * Toccandola si sveglia sopra la pagina, che si sfoca nella sua luce; la conversazione
 * scorre in una nuvoletta, si scrive dal box in basso, e quando ci si saluta torna a dormire.
 */
/** E13 · Cambiando pagina la fata torna a dormire, ma non mentre sta ancora rispondendo. */
export function sleepsOnMove(moved: boolean, answering: boolean): boolean {
  return moved && !answering;
}

/** E17 · Dopo una scelta su un promemoria: si può lasciare due parole, oppure niente. */
function NudgeComment({ choice, onClose }: { choice: { kind: Nudge['kind']; choice: 'done' | 'later' | 'off' }; onClose: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const send = async () => {
    const comment = text.trim();
    if (comment) await apiPost('/api/nudges/feedback', { ...choice, comment }).catch(() => undefined);
    setSent(true);
    window.setTimeout(onClose, 1500);
  };
  if (sent) return <p className="nudge-comment-thanks" role="status">{t('nudge.thanks')}</p>;
  return (
    <form
      className="nudge-comment"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label htmlFor="nudge-comment-text">{t(`nudge.chosen.${choice.choice}`)} {t('nudge.commentLabel')}</label>
      <input id="nudge-comment-text" value={text} maxLength={600} onChange={(e) => setText(e.target.value)} />
      <button type="submit">{t('nudge.commentSend')}</button>
      <button type="button" className="is-quiet" onClick={onClose}>
        {t('nudge.commentSkip')}
      </button>
    </form>
  );
}

export function FairyLayer() {
  const { isAuthenticated, user } = useAuth();
  const gate = useFairyGate();
  const { pathname } = useLocation();
  // Sulle pagine aperte a tutti (la home) il controllo d'accesso non passa: qui si chiede l'account
  // direttamente. Se la persona deve ancora inserire il codice o finire il primo accesso, la lucciola aspetta.
  useEffect(() => {
    if (!isAuthenticated || !user?.id || gate.uid === user.id) return;
    let alive = true;
    apiGet<Account>('/api/me')
      .then((me) => {
        if (alive && me.onboarded) {
          setFairyGate({ uid: user.id, account: me, refresh: async () => setFairyGate({ account: await apiGet<Account>('/api/me') }) });
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isAuthenticated, user?.id, gate.uid]);
  const enabled = isAuthenticated && !!user?.id && gate.uid === user.id && !NO_FAIRY.includes(pathname);
  if (!enabled) return null;
  return (
    <AccountContext.Provider value={{ account: gate.account, refresh: gate.refresh }}>
      <FairyStage key={user!.id} />
    </AccountContext.Provider>
  );
}

export function FairyStage() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const gate = useFairyGate();
  const vp = useViewport();
  const home = pathname === FAIRY_HOME;
  const name = gate.account?.nickname || '';
  const visible = useDiscovery();
  const [params, setParams] = useSearchParams();
  const openParam = params.get('open');
  const room = home && isRoom(openParam) ? openParam : null;

  const [phase, setPhase] = useState<Phase>('asleep');
  const [text, setText] = useState('');
  // Dettatura: il pezzo che si sta ancora pronunciando (si vede nel campo) e l'eventuale errore.
  const [dictating, setDictating] = useState('');
  const [dictError, setDictError] = useState('');
  const [typed, setTyped] = useState(0);
  const [idle, setIdle] = useState(false);
  /** Il campo per scrivere compare solo quando si sceglie di rispondere: è Elayra a condurre. */
  const [replying, setReplying] = useState(false);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const history = useBubbleHistory(bubbleRef);
  const focus = useFairyFocusState();
  const [focusRect, setFocusRect] = useState<DOMRect | null>(null);
  // Segue il punto indicato dalla pagina anche quando si scorre o cambia la finestra.
  useEffect(() => {
    if (!focus) {
      setFocusRect(null);
      return;
    }
    const measure = () => {
      const el = document.querySelector(focus.selector);
      const r = el?.getBoundingClientRect();
      setFocusRect(r && r.width + r.height > 0 && r.bottom > 0 && r.top < window.innerHeight ? r : null);
    };
    measure();
    const id = window.setInterval(measure, 500);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [focus]);
  /** La Daily Light scritta qui: il prossimo messaggio diventa l'intenzione o la chiusura. */
  const [ritual, setRitual] = useState<'morning' | 'evening' | null>(null);
  const [tarotStage, setTarotStage] = useState<'idle' | 'star' | 'reading'>('idle');
  const [reading, setReading] = useState<string | null>(null);
  // Uno strumento proposto da Elayra in chat: il giochino si apre sopra la conversazione.
  const [tool, setTool] = useState<{ key: ToolKey; text: string } | null>(null);
  const roomLevels = useLevels();
  const [hintHidden, setHintHidden] = useState(readHintHidden);
  const chat = useFairyChat();
  const nudges = useNudges(pathname);
  /** Dopo che la persona ha parlato, Elayra non interrompe con i promemoria. */
  const userSpoke = useRef(false);
  /** La nuvoletta a cui Elayra ha già aggiunto un promemoria: uno solo per volta. */
  const nudgedKey = useRef<number | null>(null);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };
  useEffect(() => clearTimers, []);

  const awake = phase === 'waking' || phase === 'awake';
  const overlay = !home && phase !== 'asleep';

  const wake = useCallback(
    (kind: 'home' | 'page') => {
      clearTimers();
      setPhase('waking');
      setTyped(0);
      userSpoke.current = false;
      chat.setBubble(null);
      void chat.greet({
        kind,
        name,
        first: t('fairy.firstHello'),
        home: t('fairy.helloHome', { name }),
        page: t('fairy.helloPage', { name }),
        generic: t('fairy.helloGeneric'),
        guestBack: name ? t('fairy.guestBack', { name }) : t('fairy.guestBackNoName'),
      });
      later(() => setPhase('awake'), STRETCH_MS);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, t]
  );

  /** Si sveglia senza salutare: serve quando è lei a proporre qualcosa (la Daily Light in chat). */
  const wakeQuietly = () => {
    clearTimers();
    setPhase('waking');
    setTyped(0);
    later(() => setPhase('awake'), STRETCH_MS);
  };

  const sleep = useCallback((wave: boolean) => {
    clearTimers();
    setReplying(false);
    history.reset();
    if (!wave) {
      setPhase('asleep');
      return;
    }
    setPhase('leaving');
    later(() => setPhase('asleep'), WAVE_MS);
  }, []);

  // Sulla fontana si sveglia da sola, un paio di secondi dopo l'arrivo.
  // Cambiando pagina mentre è sveglia, torna a dormire nel suo angolo.
  const lastPath = useRef(pathname);
  // E13 · Se Elayra sta ancora rispondendo, cambiare pagina non chiude la chat: la risposta
  // finisce sotto gli occhi della persona invece di perdersi a metà.
  const busy = useRef(false);
  busy.current = chat.thinking || chat.streaming;
  useEffect(() => {
    const moved = lastPath.current !== pathname;
    lastPath.current = pathname;
    if (sleepsOnMove(moved, busy.current)) sleep(false);
    if (home && !room) {
      const id = window.setTimeout(() => wake('home'), WAKE_DELAY_MS);
      return () => window.clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Esc la saluta.
  useEffect(() => {
    if (!awake) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sleep(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [awake, sleep]);

  // ── La nuvoletta scrive lettera per lettera ─────────────────────────────
  const bubble = chat.bubble;
  const parts = useMemo(() => (bubble ? splitElayra(bubble.content) : []), [bubble]);
  const fullLength = parts.reduce((n, p) => n + p.text.length, 0);
  const boundaries = useMemo(() => {
    const b = new Set<number>();
    let n = 0;
    parts.forEach((p, i) => {
      n += p.text.length;
      if (i < parts.length - 1) b.add(n);
    });
    return b;
  }, [parts]);
  const bubbleKey = bubble?.key;
  useEffect(() => setTyped(0), [bubbleKey]);
  useEffect(() => {
    if (phase !== 'awake' && phase !== 'waking') return;
    if (typed >= fullLength) return;
    if (reducedMotion()) {
      setTyped(fullLength);
      return;
    }
    let flat = '';
    parts.forEach((p) => (flat += p.text));
    const prev = flat[typed - 1] || '';
    const delay = boundaries.has(typed) ? 750 : /[.!?…]/.test(prev) ? 260 : /[,;:]/.test(prev) ? 120 : 24;
    const id = window.setTimeout(() => setTyped((n) => n + 1), delay);
    return () => window.clearTimeout(id);
  }, [typed, fullLength, parts, boundaries, phase]);

  const doneTyping = typed >= fullLength && !chat.streaming && !chat.thinking;
  const signals = bubble ? fairySignals(bubble.content) : { mood: null, goodbye: false };

  // Finito di parlare: se ci si è salutate, saluta con la mano e si riaddormenta; se no, aspetta seduta.
  useEffect(() => {
    setIdle(false);
    if (phase !== 'awake' || !doneTyping || !bubble) return;
    if (signals.goodbye) {
      const id = window.setTimeout(() => sleep(true), 1800);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => setIdle(true), YOGI_AFTER_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, doneTyping, bubbleKey, signals.goodbye]);

  // I momenti della giornata li ricorda Elayra, dopo il saluto, come un messaggio suo.
  const pendingNudge = nudges.next;
  useEffect(() => {
    if (!pendingNudge || phase !== 'awake' || !doneTyping || !bubble || replying || ritual || userSpoke.current) return;
    if ((bubble.kind && bubble.kind !== 'greeting') || nudgedKey.current === bubble.key || signals.goodbye) return;
    const key = bubble.key;
    const id = window.setTimeout(() => {
      nudgedKey.current = key;
      chat.setBubble((b) =>
        b && b.key === key ? { ...b, content: `${b.content}\n[[pausa]]\n${t(`nudge.${pendingNudge.kind}`)}`, kind: 'nudge', nudge: pendingNudge } : b
      );
    }, 1400);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingNudge, phase, doneTyping, bubbleKey, replying, ritual]);

  const pose: FairyPose =
    phase === 'asleep'
      ? 'sleep'
      : phase === 'waking'
        ? 'stretch'
        : phase === 'leaving'
          ? 'wave'
          : chat.thinking
            ? 'think'
            : !doneTyping
              ? signals.mood || 'serene'
              : text.trim()
                ? 'listen'
                : idle
                  ? 'yogi'
                  : signals.mood || 'serene';

  // ── Dove sta la fata ────────────────────────────────────────────────────
  const mobile = vp.w < 720;
  const f = fountainLayout(vp.w, vp.h);
  // Il cerchio delle stanze sta al centro dello spazio libero, con la lucina nel mezzo: su telefono è rotondo.
  const orbitCy = vp.nav + (vp.h - vp.nav) * (mobile ? 0.4 : 0.47);
  const orbitSquash = mobile ? 1 : 0.86;
  const orbitR = Math.max(
    mobile ? 110 : 160,
    Math.min(vp.w * (mobile ? 0.4 : 0.42), mobile ? 160 : 260, (orbitCy - vp.nav - 40) / orbitSquash)
  );
  let size: number;
  let x: number;
  let y: number;
  if (home) {
    // Sveglia o addormentata, sulla casa la lucina sta al centro del cerchio delle stanze.
    size = mobile ? 76 : 96;
    x = f.bowlX - size / 2;
    y = orbitCy - size / 2;
  } else if (phase === 'asleep') {
    size = mobile ? 56 : 72;
    x = vp.w - size - (mobile ? 10 : 18);
    y = vp.h - size - (mobile ? 10 : 18);
  } else {
    size = mobile ? 84 : 110;
    x = mobile ? vp.w / 2 - size / 2 : Math.max(16, vp.w * 0.16);
    y = mobile ? vp.nav + 6 : vp.h / 2 - size * 0.9;
  }
  // In una pagina, da addormentata, la lucina va dove serve l'attenzione e lo dice con la nuvoletta.
  const pointing = (!home || !!room) && phase === 'asleep' && !!focus && !!focusRect;
  const pointStyle: CSSProperties = {};
  if (pointing && focusRect) {
    size = mobile ? 40 : 48;
    x = Math.min(vp.w - size - 8, Math.max(8, focusRect.left - size * 0.6));
    y = Math.min(vp.h - size - 8, Math.max(vp.nav + 8, focusRect.top - size * 0.75));
    const below = y < vp.nav + 120;
    pointStyle.left = Math.min(vp.w - 280, Math.max(8, x + size * 0.8));
    if (below) pointStyle.top = y + size + 6;
    else pointStyle.bottom = vp.h - y + 4;
  }
  const fairyStyle: CSSProperties = { transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, width: size };

  // La pagina sotto prende la luce della fata e si sfoca.
  useEffect(() => {
    document.body.classList.toggle('fairy-home', home);
    document.body.classList.toggle('fairy-open', overlay);
    return () => {
      document.body.classList.remove('fairy-home');
      document.body.classList.remove('fairy-open');
    };
  }, [home, overlay]);

  const sendNow = () => {
    const content = text.trim();
    if (!content || chat.thinking || chat.streaming) return;
    setText('');
    setIdle(false);
    setReplying(false);
    userSpoke.current = true;
    const kind = ritual;
    setRitual(null);
    void chat.send(
      content,
      t('chat.error.generic'),
      kind
        ? {
            kind,
            day: localDayString(),
            onSaved: (done) => {
              if (done.both) window.setTimeout(() => void maybeShowTarot(), 2500);
            },
          }
        : undefined
    );
  };

  const openPage = (path: string) => {
    sleep(false);
    navigate(path);
  };

  /** Sulla fontana le stanze si aprono in una finestra sopra di lei; il Diario resta una pagina. */
  const openRoom = (key: string) => {
    if (key === 'daily-light') {
      void openDailyLight();
      return;
    }
    if (home && isRoom(key)) {
      sleep(false);
      setParams({ open: key });
      return;
    }
    const page = pageByKey(key);
    if (page) openPage(page.path);
    else if (key === 'profile') openPage('/profile');
    else if (key === 'lore') openPage('/lore');
  };
  const closeRoom = () => {
    const next = new URLSearchParams(params);
    next.delete('open');
    setParams(next);
  };
  const levels = useLevels();
  const items = orbitItems(visible, t, !lockedLevel(levels, 'lore'));

  const startRitual = (kind: 'morning' | 'evening') => {
    void markDiscovered('daily-light');
    setRitual(kind);
    setText('');
    setReplying(true);
    if (phase === 'asleep') wakeQuietly();
    chat.setBubble({ key: Date.now(), content: t(kind === 'morning' ? 'ritual.morningIntro' : 'ritual.eveningIntro') });
  };

  /** La Daily Light si fa qui con Elayra: sceglie da sola quale dei due momenti manca. Se sono fatti tutti e due, lo dice. */
  const openDailyLight = async () => {
    const hour = new Date().getHours();
    const evening = hour >= 17 || hour < 4;
    try {
      const today = await apiGet<{ morning: unknown; evening: unknown }>(`/api/rituals?day=${localDayString()}`);
      const pick = !today.evening && (evening || today.morning) ? 'evening' : !today.morning ? 'morning' : null;
      if (pick) return startRitual(pick);
      setRitual(null);
      if (phase === 'asleep') wakeQuietly();
      chat.setBubble({ key: Date.now(), content: t('ritual.doneToday') });
    } catch {
      startRitual(evening ? 'evening' : 'morning');
    }
  };
  // Il vecchio indirizzo della Daily Light (e i link nelle email) arrivano qui con ?light=1.
  const lightParam = home && params.get('light') === '1';
  useEffect(() => {
    if (!lightParam) return;
    const next = new URLSearchParams(params);
    next.delete('light');
    setParams(next, { replace: true });
    void openDailyLight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lightParam]);

  /** "Vai" su un promemoria: la Daily Light si fa qui, il resto si apre. */
  const actNudge = (n: Nudge) => {
    nudges.done(n);
    chat.setBubble((b) => (b && b.nudge === n ? { ...b, kind: 'greeting', nudge: undefined } : b));
    if (n.kind === 'morning' || n.kind === 'evening') return startRitual(n.kind);
    if (home) return openRoom(n.page);
    openPage(pageByKey(n.page)?.path || '/journal');
  };
  const laterNudge = (n: Nudge) => {
    nudges.done(n);
    chat.setBubble((b) => (b && b.nudge === n ? { ...b, kind: 'greeting', nudge: undefined } : b));
  };
  /** E17 · Fatto, Più tardi, Non mi serve più: poi un commento facoltativo. */
  const [nudgeChoice, setNudgeChoice] = useState<{ kind: Nudge['kind']; choice: 'done' | 'later' | 'off' } | null>(null);
  const chooseNudge = (n: Nudge, choice: 'done' | 'later' | 'off') => {
    if (choice === 'off') turnOff(n.kind);
    laterNudge(n);
    setNudgeChoice({ kind: n.kind, choice });
  };

  /** Le tre carte, se oggi sono pronte e non ancora lette. */
  const maybeShowTarot = async () => {
    try {
      const state = await apiGet<{ optOut: boolean; eligible: boolean; reading: unknown }>(`/api/tarot?day=${localDayString()}`);
      if (state.eligible && !state.optOut && !state.reading) setTarotStage('star');
    } catch {
      /* le carte restano nella stanza Tarocchi */
    }
  };

  // Ciò che si vede finora nella nuvoletta.
  let left = typed;
  const shownParts = parts.map((p) => {
    const take = Math.max(0, Math.min(p.text.length, left));
    left -= p.text.length;
    return { ...p, shown: p.text.slice(0, take), complete: take >= p.text.length };
  });
  const showBubble = (phase === 'awake' || phase === 'waking') && !!bubble;
  const bubbleDone = !!bubble && !waitingNow(chat, bubble, fullLength) && typed >= fullLength;
  // Finito di parlare, Elayra lascia subito la riga per rispondere (niente pulsante «Rispondi»),
  // tranne quando propone qualcosa da scegliere.
  const answering = replying || (bubbleDone && !!bubble && bubble.kind !== 'nudge' && bubble.kind !== 'limit');
  const waiting = waitingNow(chat, bubble, fullLength);
  const lightX = x + size / 2;
  const lightY = y + size / 2;

  return (
    <>
      {home && <FountainScene cx={f.bowlX} cy={orbitCy} r={orbitR} />}
      {home && !room && items.length > 0 && (
        <HomeOrbit
          items={items}
          cx={f.bowlX}
          cy={orbitCy}
          radius={orbitR}
          squash={orbitSquash}
          onPick={openRoom}
        />
      )}
      {home && !room && visible?.includes('daily-light') && <DayCard refreshKey={`${bubbleKey ?? ''}:${tarotStage}`} />}
      {home && !room && visible?.includes('daily-light') && <NextStep refreshKey={`${bubbleKey ?? ''}:${ritual ?? ''}`} onStart={startRitual} />}
      {room && <RoomModal room={room} label={items.find((i) => i.key === room)?.label || ''} onClose={closeRoom} />}

      {overlay && (
        <div
          className={`fairy-backdrop ${phase === 'leaving' ? 'is-leaving' : ''}`}
          style={{ ['--lx' as string]: `${lightX}px`, ['--ly' as string]: `${lightY}px` }}
          onClick={() => sleep(true)}
          aria-hidden="true"
        />
      )}

      <button
        type="button"
        className={`fairy-sprite ${home && !pointing ? 'is-home' : ''} ${pointing ? 'is-pointing' : ''} ${phase === 'asleep' ? 'is-asleep' : 'is-awake'}`}
        style={fairyStyle}
        onClick={() => (phase === 'asleep' ? wake(home ? 'home' : 'page') : setReplying(true))}
        aria-label={phase === 'asleep' ? t('fairy.wake') : 'Elayra'}
        tabIndex={phase === 'asleep' ? 0 : -1}
      >
        <Firefly pose={pose} />
      </button>

      {pointing && focus && (
        <div className="fairy-point" style={pointStyle} role="status">
          <button type="button" className="fairy-point-text" onClick={() => wake(home ? 'home' : 'page')}>
            {focus.text}
          </button>
        </div>
      )}

      {phase === 'asleep' && !hintHidden && !pointing && (
        <div
          className={`fairy-sleep-hint ${home ? 'is-home' : ''}`}
          style={
            home
              ? { left: 0, right: 0, margin: '0 auto', width: 'fit-content', top: orbitCy + orbitR * orbitSquash + 40 }
              : { right: vp.w - x - size, bottom: vp.h - y + 6 }
          }
        >
          <button type="button" className="fairy-sleep-hint-text" onClick={() => wake(home ? 'home' : 'page')}>
            {t('fairy.sleepHint')}
          </button>
          <button
            type="button"
            className="fairy-sleep-hint-hide"
            onClick={() => {
              setHintHidden(true);
              writeHintHidden();
            }}
          >
            {t('fairy.sleepHintHide')}
          </button>
        </div>
      )}

      {/* Quando Elayra parla, lo schermo si oscura come in ombra e le sue parole stanno al centro, sopra a tutto. */}
      {showBubble && <div className="fairy-shade" onClick={() => sleep(true)} aria-hidden="true" />}
      <div className={`fairy-stage ${showBubble ? 'is-speaking' : ''}`}>
      {chat.crisis && <CrisisCard onClose={chat.closeCrisis} />}
      {showBubble && (
        <div
          ref={bubbleRef}
          className={`fairy-bubble ${mobile ? 'is-mobile' : ''} ${bubble.kind === 'error' ? 'is-error' : ''}`}
          role="log"
          aria-live="polite"
          {...history.handlers}
        >
          <button type="button" className="fairy-bubble-close" onClick={() => sleep(true)} aria-label={t('fairy.close')} title={t('fairy.close')}>
            ×
          </button>
          <BubbleHistory
            lines={history.lines}
            loading={history.loading}
            hasMore={history.hasMore}
            onMore={() => void history.loadOlder()}
            name={name}
            skip={[bubble.content, bubble.userLine || '']}
          />
          {bubble.userLine && <p className="fairy-bubble-user">{bubble.userLine}</p>}
          {shownParts.map((p, i) =>
            p.shown || (p.complete && (p.pages.length || p.consent || p.chapters?.length || p.games?.length || p.milestone || p.commitment)) ? (
              <div key={i} className="fairy-bubble-part">
                {p.shown && (
                  <p>
                    {p.shown}
                    {!p.complete && <span className="fairy-caret" aria-hidden="true" />}
                  </p>
                )}
                {p.complete && p.consent && <ConsentAsk />}
                {p.complete && <PathInChat part={p} onGame={(key, text) => setTool({ key: key as ToolKey, text })} />}
                {p.complete && p.chapters && p.chapters.length > 0 && (
                  <div className="chat-page-buttons">
                    {p.chapters.map((slug) => (
                      <button key={slug} type="button" className="chat-page-button book-appendix" onClick={() => setReading(slug)}>
                        {t('book.read')}
                      </button>
                    ))}
                  </div>
                )}
                {p.complete && p.pages.length > 0 && (
                  <div className="chat-page-buttons">
                    {p.pages.map((key) => {
                      const page = pageByKey(key);
                      if (!page) return null;
                      return (
                        <button key={key} type="button" className="chat-page-button" onClick={() => openRoom(page.key)}>
                          {t('guide.open', { page: t(page.label) })}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null
          )}
          {waiting && (
            <div className="typing-indicator" aria-label={t('journal.chat.thinking')}>
              <span />
              <span />
              <span />
            </div>
          )}
          {nudgeChoice && <NudgeComment choice={nudgeChoice} onClose={() => setNudgeChoice(null)} />}
          {bubbleDone && !answering && (
            <div className="fairy-choices">
              {bubble.kind === 'limit' ? (
                <button type="button" className="fairy-choice is-main" onClick={() => openRoom('plans')}>
                  {t('fairy.seePlans')}
                </button>
              ) : bubble.kind === 'nudge' && bubble.nudge ? (
                <>
                  <button type="button" className="fairy-choice is-main" onClick={() => actNudge(bubble.nudge!)}>
                    {t('nudge.go')}
                  </button>
                  <button type="button" className="fairy-choice" onClick={() => setReplying(true)}>
                    {t('fairy.reply')}
                  </button>
                  <button type="button" className="fairy-choice" onClick={() => chooseNudge(bubble.nudge!, 'done')}>
                    {t('nudge.doneIt')}
                  </button>
                  <button type="button" className="fairy-choice is-quiet" onClick={() => chooseNudge(bubble.nudge!, 'later')}>
                    {t('nudge.skip')}
                  </button>
                  <button type="button" className="fairy-choice is-quiet" onClick={() => chooseNudge(bubble.nudge!, 'off')}>
                    {t('nudge.off')}
                  </button>
                </>
              ) : (
                <button type="button" className="fairy-choice is-main" onClick={() => setReplying(true)}>
                  {t('fairy.reply')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {(phase === 'awake' || phase === 'waking') && (
        <div className={`fairy-input ${home ? 'is-home' : ''} ${answering ? '' : 'is-collapsed'}`}>
          {ritual && (
            <div className="ritual-banner">
              <span className="ritual-banner-dot" aria-hidden="true" />
              <span className="ritual-banner-text">{t(ritual === 'morning' ? 'ritual.morningLabel' : 'ritual.eveningLabel')}</span>
              <button type="button" className="ritual-banner-cancel" onClick={() => setRitual(null)}>
                {t('ritual.cancel')}
              </button>
            </div>
          )}
          {answering && (
          <div className="fairy-input-row">
            <TextArea
              value={dictating ? appendDictated(text, dictating) : text}
              onChange={(v) => {
                setDictating('');
                setText(v);
              }}
              placeholder=" "
              ariaLabel={t('chat.inputLabel')}
              rows={1}
              maxLength={4000}
              autoFocus
              className="fairy-textarea"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  sendNow();
                }
              }}
            />
            {/* Il cursore della console: a campo vuoto una linea d'oro lampeggia dove si scrive. */}
            {!text && !dictating && <span className="fairy-console-cursor" aria-hidden="true" />}
            <DictationButton
              disabled={chat.thinking || chat.streaming}
              onText={(piece) => {
                setDictating('');
                setText((prev) => appendDictated(prev, piece));
              }}
              onInterim={setDictating}
              onError={setDictError}
            />
            <button
              type="button"
              className="chat-send"
              aria-label={t('chat.send')}
              title={t('chat.send')}
              onClick={sendNow}
              disabled={chat.thinking || chat.streaming || !text.trim()}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          )}
          {answering && (
            <p className="fairy-input-foot">
              {dictError ? (
                <span className="fairy-dictation-error" role="alert">
                  {dictError}
                </span>
              ) : (
                <span className="fairy-disclaimer">{t('chat.disclaimer')}</span>
              )}
            </p>
          )}
        </div>
      )}
      </div>

      <TreasureChest />
      {tarotStage === 'star' && <TarotStar onDone={() => setTarotStage('reading')} />}
      {reading && <BookReader slug={reading} day={localDayString()} open onClose={() => setReading(null)} />}
      {tool && TOOL_LEVEL[tool.key] && (
        <PathGame
          level={TOOL_LEVEL[tool.key]}
          levelName={t(`tool.${tool.key}`)}
          name={name}
          response={tool.text}
          forgeOpen={!lockedLevel(roomLevels, 'forge')}
          onClose={() => setTool(null)}
        />
      )}
      {/* La lettura parte insieme alla stella: quando la luce è al massimo, le carte sono già arrivate. */}
      {tarotStage !== 'idle' && (
        <TarotModal day={localDayString()} fromStar waiting={tarotStage === 'star'} onClose={() => setTarotStage('idle')} />
      )}

    </>
  );
}
