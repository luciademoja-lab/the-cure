import { lazy, ReactNode, Suspense, useEffect, useRef } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { markDiscovered, PageKey, PAGES } from '../../lib/discovery';

/**
 * La schermata unica: attorno alla fontana ruotano piano le icone delle stanze già scoperte.
 * Toccandone una, la stanza si apre in una finestra sopra la fontana; il Diario resta una pagina a sé.
 */

const Tarot = lazy(() => import('../../pages/TarotPage').then((m) => ({ default: m.TarotPage })));
const Path = lazy(() => import('../../pages/GamingPage').then((m) => ({ default: m.GamingPage })));
const Sync = lazy(() => import('../../pages/SynchronicitiesPage').then((m) => ({ default: m.SynchronicitiesPage })));
const Forge = lazy(() => import('../../pages/TheForgePage').then((m) => ({ default: m.TheForge })));
const Collective = lazy(() => import('../../pages/CollectivePage').then((m) => ({ default: m.CollectivePage })));
const Plans = lazy(() => import('../../pages/PlansPage').then((m) => ({ default: m.PlansPage })));
const Profile = lazy(() => import('../../pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));

/** La Daily Light non è una stanza: si fa in chat con Elayra. */
export type RoomKey = Exclude<PageKey, 'journal' | 'diary' | 'daily-light'> | 'profile';

const ROOMS: Record<RoomKey, () => ReactNode> = {
  tarot: () => <Tarot />,
  path: () => <Path />,
  synchronicities: () => <Sync />,
  forge: () => <Forge />,
  collective: () => <Collective />,
  plans: () => <Plans />,
  profile: () => <Profile />,
};

export const isRoom = (key: string | null | undefined): key is RoomKey => !!key && key in ROOMS;

export const ICONS: Record<string, ReactNode> = {
  diary: <path d="M6 4h9a3 3 0 0 1 3 3v13H8a2 2 0 0 1-2-2V4Zm0 14a2 2 0 0 1 2-2h10M9 8h6M9 11h4" />,
  'daily-light': (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </>
  ),
  tarot: (
    <>
      <rect x="6" y="3.5" width="12" height="17" rx="2" />
      <path d="M12 8l1.4 2.8 3 .4-2.2 2.1.5 3L12 14.9l-2.7 1.4.5-3-2.2-2.1 3-.4Z" />
    </>
  ),
  path: <path d="M12 12a1.5 1.5 0 1 0 0-.01M12 12c0-3 4-3 4 0s-3 5-6 4-4-5-1-8 9-2 9 4-6 9-11 6" />,
  synchronicities: <path d="M7 9a3 3 0 1 0 0 6c2.5 0 3.5-6 6.5-6a3 3 0 1 1 0 6C11 15 10 9 7 9Z" />,
  forge: <path d="M12 3c1.5 3-2 4.5-2 7.5a2 2 0 0 0 4 0c2 1.5 2.5 3.5 2 5.5a4 4 0 0 1-8 0C8 12 12 9 12 3ZM5 21h14" />,
  collective: (
    <>
      <circle cx="5" cy="7" r="1.4" />
      <circle cx="12" cy="4.5" r="1.4" />
      <circle cx="19" cy="9" r="1.4" />
      <circle cx="15" cy="18" r="1.4" />
      <circle cx="7" cy="16" r="1.4" />
      <path d="M6.3 6.5l4.4-1.5M13.3 5.2l4.4 3.2M18.4 10.3l-2.7 6.4M13.6 18l-5.2-1.6M6.6 14.6 5.3 8.4" />
    </>
  ),
  plans: <path d="M6 9l6-5 6 5-6 11Zm0 0h12M9.5 9 12 20l2.5-11L12 4" />,
  lore: <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5Zm0 0V19.5" />,
  profile: (
    <>
      <circle cx="12" cy="9" r="3.5" />
      <path d="M5 20c1-3.5 4-5 7-5s6 1.5 7 5" />
    </>
  ),
};

/** L'icona di una stanza, la stessa dei medaglioni (serve anche al forziere). */
export function PageIcon({ page, size = 24 }: { page: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[page]}
    </svg>
  );
}

export type OrbitItem = { key: string; label: string };

/** Le voci del cerchio: le stanze scoperte, il Diario se c'è, Lore da L'Ascolto in poi, e sempre il Profilo. */
export function orbitItems(visible: PageKey[] | null, t: (k: string) => string, loreOpen = true): OrbitItem[] {
  const seen = visible ?? [];
  const items: OrbitItem[] = PAGES.filter((p) => p.key !== 'journal' && seen.includes(p.key)).map((p) => ({ key: p.key, label: t(p.label) }));
  // Lore (il libro da cui è nata Elayra) arriva con il secondo livello del Percorso.
  if (loreOpen) items.push({ key: 'lore', label: t('nav.lore') });
  items.push({ key: 'profile', label: t('nav.profile') });
  return items;
}

/**
 * L'angolo di ogni medaglione: girati di mezzo passo, così nessuno sta proprio sopra la lucina
 * (dove si apre la nuvoletta) né proprio sotto. Con due voci stanno ai due lati.
 */
export function orbitAngle(i: number, n: number): number {
  return (i / n) * Math.PI * 2 - Math.PI / 2 + Math.PI / n;
}

export function HomeOrbit({
  items,
  cx,
  cy,
  radius,
  squash = 0.86,
  onPick,
}: {
  items: OrbitItem[];
  /** Il centro del cerchio: la lucina sveglia. */
  cx: number;
  cy: number;
  radius: number;
  /** Quanto il cerchio è schiacciato in altezza (1 = rotondo). */
  squash?: number;
  onPick: (key: string) => void;
}) {
  return (
    <nav className="home-orbit" style={{ left: cx, top: cy, width: radius * 2, height: radius * 2 * squash }} aria-label="Menu">
      <div className="home-orbit-ring">
        {items.map((item, i) => {
          const a = orbitAngle(i, items.length);
          return (
            <button
              key={item.key}
              type="button"
              className="home-orbit-item"
              style={{ left: `${50 + 50 * Math.cos(a)}%`, top: `${50 + 50 * Math.sin(a)}%` }}
              onClick={() => onPick(item.key)}
              aria-label={item.label}
            >
              <span className="home-medal" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
                  {ICONS[item.key]}
                </svg>
              </span>
              <span className="home-medal-label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** Una stanza aperta sopra la fontana. Esc o la × la chiudono e si torna alla lucciola. */
export function RoomModal({ room, label, onClose }: { room: RoomKey; label: string; onClose: () => void }) {
  const { t } = useTranslation();
  const body = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (room !== 'profile') void markDiscovered(room);
    // Ogni stanza si apre dall'inizio.
    body.current?.scrollTo?.(0, 0);
  }, [room]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="room-backdrop" onClick={onClose}>
      <div className="room-modal" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="room-close" onClick={onClose} aria-label={t('fairy.close')}>
          ×
        </button>
        <div className="room-body" ref={body}>
          <Suspense fallback={<p className="room-loading">{t('common.loading')}</p>}>{ROOMS[room]()}</Suspense>
        </div>
      </div>
    </div>
  );
}
