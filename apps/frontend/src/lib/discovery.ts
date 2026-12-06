import { useEffect, useState } from 'react';
import { apiGet, apiPost } from './api';
import { supabase } from './supabase';

/**
 * La scoperta dell'app: nel menu si vedono solo le pagine già visitate.
 * Le altre restano posti vuoti finché Elayra non le presenta e la persona non ci entra.
 */
export const PAGES = [
  { key: 'journal', path: '/journal', label: 'nav.journal' },
  { key: 'diary', path: '/diario', label: 'nav.diary' },
  { key: 'daily-light', path: '/journal?light=1', label: 'nav.dailyLight' },
  { key: 'tarot', path: '/tarot', label: 'nav.tarot' },
  { key: 'path', path: '/gaming', label: 'nav.path' },
  { key: 'synchronicities', path: '/synchronicities', label: 'nav.synchronicities' },
  { key: 'forge', path: '/forge', label: 'nav.forge' },
  { key: 'collective', path: '/collective', label: 'nav.collective' },
  { key: 'plans', path: '/plans', label: 'nav.plans' },
] as const;

export type PageKey = (typeof PAGES)[number]['key'];

/** Nomi con cui Elayra a volte scrive una pagina (in italiano o come si legge nel menu). */
const ALIASES: Record<string, PageKey> = {
  elayra: 'journal',
  chat: 'journal',
  diario: 'diary',
  luce: 'daily-light',
  'daily-light': 'daily-light',
  dailylight: 'daily-light',
  percorso: 'path',
  'il-percorso': 'path',
  gaming: 'path',
  tarocchi: 'tarot',
  sincronicita: 'synchronicities',
  'sincronicità': 'synchronicities',
  forgia: 'forge',
  'la-forgia': 'forge',
  collettivo: 'collective',
  piani: 'plans',
};

export const pageByKey = (key: string) => {
  const k = key.trim().toLowerCase().replace(/\s+/g, '-');
  return PAGES.find((p) => p.key === k) ?? PAGES.find((p) => p.key === ALIASES[k]);
};
export const pageByPath = (path: string) => PAGES.find((p) => p.path === path);

/** Un forziere ancora chiuso: la stanza appena sbloccata e i punti luce che contiene. */
export type Reward = { page: PageKey; points: number };
/** Cosa apre una stanza: gli ingredienti del Percorso (Forgia, Collettivo) o il lato esoterico (Tarocchi, Sincronicità, libro). */
export type RoomRule = 'forge' | 'collective' | 'esoteric';
/** Gli ingredienti del Percorso conquistati, le stanze ancora chiuse e se il libro (Lore) è aperto. */
export type Levels = { level: number; locked: { page: PageKey; rule: RoomRule }[]; lore: boolean };
type State = { visible: PageKey[] | null; rewards: Reward[]; levels: Levels | null };
let state: State = { visible: null, rewards: [], levels: null };
type DiscoveryResponse = { visible: PageKey[]; rewards?: Reward[]; level?: number; locked?: Levels['locked']; lore?: boolean };
const levelsOf = (d: DiscoveryResponse): Levels | null =>
  typeof d.level === 'number' ? { level: d.level, locked: d.locked ?? [], lore: Boolean(d.lore) } : state.levels;
const listeners = new Set<(s: State) => void>();
const emit = (next: State) => {
  state = next;
  listeners.forEach((l) => l(state));
};

const isAal2 = async () => {
  try {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    // Accesso completo: codice già inserito, oppure 2FA non attivata.
    return !!data && (data.currentLevel === 'aal2' || data.nextLevel !== 'aal2');
  } catch {
    return false;
  }
};

/** Carica le pagine scoperte (ad accesso completo: prima il server non risponde). */
export async function loadDiscovery(): Promise<void> {
  if (!(await isAal2())) return;
  try {
    const data = await apiGet<DiscoveryResponse>('/api/discovery');
    emit({ visible: data.visible, rewards: data.rewards ?? state.rewards, levels: levelsOf(data) });
  } catch {
    /* il menu resta com'è */
  }
}

/** La persona è entrata in una pagina: se è nuova, si accende nel menu. */
export async function markDiscovered(key: PageKey): Promise<void> {
  if (state.visible?.includes(key)) return;
  if (!(await isAal2())) return;
  try {
    const data = await apiPost<DiscoveryResponse>('/api/discovery', { page: key });
    emit({ visible: data.visible, rewards: data.rewards ?? state.rewards, levels: levelsOf(data) });
  } catch {
    /* riproverà alla prossima visita */
  }
}

export function resetDiscovery() {
  emit({ visible: null, rewards: [], levels: null });
}

/** Apre il forziere: i punti luce entrano nel totale. Restituisce i punti e il nuovo totale. */
export async function openReward(page: PageKey): Promise<{ points: number; lightPoints: number }> {
  return apiPost<{ points: number; lightPoints: number }>(`/api/rewards/${page}/open`);
}

/** Il forziere aperto si mette via: compare il prossimo, se c'è. */
export function dismissReward(page: PageKey) {
  emit({ ...state, rewards: state.rewards.filter((x) => x.page !== page) });
}

/** I forzieri ancora da aprire. */
export function useRewards(): Reward[] {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s.rewards;
}

/** Le pagine visibili; null finché non si sa (o per chi non è entrato). */
export function useDiscovery(): PageKey[] | null {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s.visible;
}

/** Il livello del Percorso e le stanze ancora chiuse; null finché non si sa. */
export function useLevels(): Levels | null {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s.levels;
}

/** Cosa apre una stanza, se oggi è ancora chiusa; null se è aperta (o se non si sa ancora). */
export function lockedLevel(levels: Levels | null, page: PageKey | 'lore'): RoomRule | null {
  if (!levels) return null;
  if (page === 'lore') return levels.lore ? null : 'esoteric';
  return levels.locked.find((l) => l.page === page)?.rule ?? null;
}
