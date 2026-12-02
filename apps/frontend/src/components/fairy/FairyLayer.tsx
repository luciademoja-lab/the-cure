import { CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { AccountContext } from '../../contexts/AccountContext';
import { useTranslation } from '../../i18n/I18nProvider';
import { setFairyGate, useFairyGate } from '../../lib/fairyGate';
import { apiGet } from '../../lib/api';
import { TarotStar } from '../tarot/TarotStar';
import { TarotModal } from '../tarot/TarotModal';
import type { Account } from '../../contexts/AccountContext';
import { pageByKey, useDiscovery } from '../../lib/discovery';
import { splitElayra } from '../molecules/ElayraBubbles';
import { ConsentAsk } from '../molecules/ConsentAsk';
import { TextArea } from '../atoms/TextArea';
import { DictationButton } from '../atoms/DictationButton';
import { UpgradeVoiceButton } from '../atoms/UpgradeVoiceButton';
import { appendDictated } from '../../hooks/useDictation';
import { Firefly } from './Firefly';
import { FountainScene, fountainLayout } from './FountainScene';
import { FairyPose, fairySignals } from './fairySignals';
import { useFairyChat } from './useFairyChat';
import { Pergamena } from './Pergamena';
import { ChatNudges } from './ChatNudges';
import { HomeOrbit, isRoom, orbitItems, RoomModal } from './HomeOrbit';
import { DayCard } from './DayCard';
import { NextStep } from './NextStep';
import './fairy.css';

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
  const [typed, setTyped] = useState(0);
  const [idle, setIdle] = useState(false);
  const [scrollOpen, setScrollOpen] = useState(false);
  /** La Daily Light scritta qui: il prossimo messaggio diventa l'intenzione o la chiusura. */
  const [ritual, setRitual] = useState<'morning' | 'evening' | null>(null);
  const [tarotStage, setTarotStage] = useState<'idle' | 'star' | 'reading'>('idle');
  const [hintHidden, setHintHidden] = useState(readHintHidden);
  const chat = useFairyChat();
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
      chat.setBubble(null);
      void chat.greet({
        kind,
        name,
        first: t('fairy.firstHello'),
        home: t('fairy.helloHome', { name }),
        page: t('fairy.helloPage', { name }),
        generic: t('fairy.helloGeneric'),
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
    setScrollOpen(false);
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
  useEffect(() => {
    const moved = lastPath.current !== pathname;
    lastPath.current = pathname;
    if (moved) sleep(false);
    if (home) {
      const id = window.setTimeout(() => wake('home'), WAKE_DELAY_MS);
      return () => window.clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Esc la saluta.
  useEffect(() => {
    if (!awake) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !scrollOpen) sleep(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [awake, scrollOpen, sleep]);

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
  let size: number;
  let x: number;
  let y: number;
  if (home) {
    size = mobile ? 76 : 96;
    x = f.bowlX - size / 2;
    y = phase === 'asleep' ? f.bowlY - size * 0.8 : f.bowlY - size * (mobile ? 2 : 2.3);
  } else if (phase === 'asleep') {
    size = mobile ? 56 : 72;
    x = vp.w - size - (mobile ? 10 : 18);
    y = vp.h - size - (mobile ? 10 : 18);
  } else {
    size = mobile ? 84 : 110;
    x = mobile ? vp.w / 2 - size / 2 : Math.max(16, vp.w * 0.16);
    y = mobile ? vp.nav + 6 : vp.h / 2 - size * 0.9;
  }
  const fairyStyle: CSSProperties = { transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, width: size };

  // La nuvoletta: accanto alla fata su schermi larghi, sopra il box di testo sui telefoni.
  const bubbleStyle: CSSProperties = {};
  const roomRight = vp.w - (x + size * 0.9) - 24;
  if (!mobile && roomRight >= 300) {
    bubbleStyle.left = x + size * 0.9;
    bubbleStyle.top = Math.max(vp.nav + 14, y - 6);
    bubbleStyle.maxWidth = Math.min(480, roomRight);
  } else {
    bubbleStyle.left = 12;
    bubbleStyle.right = 12;
    if (mobile && !home) bubbleStyle.top = y + size + 4;
    else bubbleStyle.top = vp.nav + 10;
  }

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
  const openRoom = (key: string, direct = false) => {
    if (key === 'daily-light' && !direct) {
      void openDailyLight();
      return;
    }
    if (home && isRoom(key)) {
      setParams({ open: key });
      return;
    }
    const page = pageByKey(key);
    if (page) openPage(page.path);
    else if (key === 'profile') openPage('/profile');
  };
  const closeRoom = () => {
    const next = new URLSearchParams(params);
    next.delete('open');
    setParams(next);
  };
  const items = orbitItems(visible, t);

  const startRitual = (kind: 'morning' | 'evening') => {
    setRitual(kind);
    setText('');
    if (phase === 'asleep') wakeQuietly();
    chat.setBubble({ key: Date.now(), content: t(kind === 'morning' ? 'ritual.morningIntro' : 'ritual.eveningIntro') });
  };

  /** La Daily Light si fa qui con Elayra: si sceglie da sola quale dei due momenti manca. Se sono fatti, si apre la stanza. */
  const openDailyLight = async () => {
    try {
      const today = await apiGet<{ morning: unknown; evening: unknown }>(`/api/rituals?day=${localDayString()}`);
      const hour = new Date().getHours();
      const evening = hour >= 17 || hour < 4;
      const pick = !today.evening && (evening || today.morning) ? 'evening' : !today.morning ? 'morning' : null;
      if (pick) return startRitual(pick);
    } catch {
      /* senza risposta si apre la stanza come prima */
    }
    openRoom('daily-light', true);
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
  const showBubble = (phase === 'awake' || phase === 'waking') && !!bubble && !scrollOpen;
  const waiting = chat.thinking || (bubble && fullLength === 0 && chat.streaming);
  const lightX = x + size / 2;
  const lightY = y + size / 2;

  return (
    <>
      {home && <FountainScene vw={vp.w} vh={vp.h} />}
      {home && !room && items.length > 0 && (
        <HomeOrbit
          items={items}
          cx={f.bowlX}
          cy={f.bowlY - (mobile ? 50 : 90)}
          radius={Math.min(f.width * 0.62, vp.w * 0.42, mobile ? 150 : 290)}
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
        className={`fairy-sprite ${home ? 'is-home' : ''} ${phase === 'asleep' ? 'is-asleep' : 'is-awake'}`}
        style={fairyStyle}
        onClick={() => phase === 'asleep' && wake(home ? 'home' : 'page')}
        aria-label={phase === 'asleep' ? t('fairy.wake') : 'Elayra'}
        tabIndex={phase === 'asleep' ? 0 : -1}
      >
        <Firefly pose={pose} />
      </button>

      {phase === 'asleep' && !hintHidden && (
        <div
          className={`fairy-sleep-hint ${home ? 'is-home' : ''}`}
          style={home ? { left: x + size / 2, bottom: vp.h - y + 6 } : { right: vp.w - x - size, bottom: vp.h - y + 6 }}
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

      {showBubble && (
        <div className={`fairy-bubble ${mobile ? 'is-mobile' : ''} ${bubble.kind === 'error' ? 'is-error' : ''}`} style={bubbleStyle} role="log" aria-live="polite">
          {bubble.userLine && <p className="fairy-bubble-user">{bubble.userLine}</p>}
          {shownParts.map((p, i) =>
            p.shown || (p.complete && (p.pages.length || p.consent)) ? (
              <div key={i} className="fairy-bubble-part">
                {p.shown && (
                  <p>
                    {p.shown}
                    {!p.complete && <span className="fairy-caret" aria-hidden="true" />}
                  </p>
                )}
                {p.complete && p.consent && <ConsentAsk />}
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
        </div>
      )}

      {(phase === 'awake' || phase === 'waking') && !scrollOpen && (
        <div className={`fairy-input ${home ? 'is-home' : ''}`}>
          <ChatNudges refreshKey={`${pathname}:${bubbleKey ?? ''}`} onGo={() => sleep(false)} onOpen={(key, kind) => (kind === 'morning' || kind === 'evening' ? startRitual(kind) : home ? openRoom(key) : openPage(pageByKey(key)?.path || '/journal'))} />
          {ritual && (
            <div className="ritual-banner">
              <span className="ritual-banner-dot" aria-hidden="true" />
              <span className="ritual-banner-text">{t(ritual === 'morning' ? 'ritual.morningLabel' : 'ritual.eveningLabel')}</span>
              <button type="button" className="ritual-banner-cancel" onClick={() => setRitual(null)}>
                {t('ritual.cancel')}
              </button>
            </div>
          )}
          <div className="fairy-input-row">
            <button type="button" className="fairy-icon-btn" onClick={() => setScrollOpen(true)} aria-label={t('fairy.scroll')} title={t('fairy.scroll')}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M7 4h10a2 2 0 0 1 2 2v11a3 3 0 0 1-3 3H7a2 2 0 0 1-2-2V6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M5 6a2 2 0 1 1 4 0v12a2 2 0 0 1-2 2M9 9h7M9 12.5h7M9 16h4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <TextArea
              value={text}
              onChange={setText}
              placeholder={ritual ? t(ritual === 'morning' ? 'ritual.morningPlaceholder' : 'ritual.eveningPlaceholder') : t('journal.placeholder')}
              ariaLabel={t('chat.inputLabel')}
              rows={1}
              maxLength={4000}
              autoFocus={!mobile}
              className="fairy-textarea"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  sendNow();
                }
              }}
            />
            <DictationButton disabled={chat.thinking || chat.streaming} onText={(piece) => setText((prev) => appendDictated(prev, piece))} />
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
          <div className="fairy-input-foot">
            <UpgradeVoiceButton />
            <span className="fairy-disclaimer">{t('chat.disclaimer')}</span>
            <button type="button" className="fairy-goodbye" onClick={() => sleep(true)}>
              {t('fairy.goodbye')}
            </button>
          </div>
        </div>
      )}

      {tarotStage === 'star' && <TarotStar onDone={() => setTarotStage('reading')} />}
      {tarotStage === 'reading' && <TarotModal day={localDayString()} fromStar onClose={() => setTarotStage('idle')} />}

      {scrollOpen && <Pergamena name={name} onClose={() => setScrollOpen(false)} />}
    </>
  );
}
