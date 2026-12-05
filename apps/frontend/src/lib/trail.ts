/**
 * I passi nell'app: le pagine visitate e i pulsanti toccati da quando la persona ha lasciato la chat.
 * Restano solo in questa scheda del browser (sessionStorage: chiusa la scheda, spariscono),
 * partono con il messaggio successivo a Elayra e poi si cancellano. Il server non li salva.
 * Mai il testo scritto: solo nomi di pagine e di pulsanti.
 */
export type TrailStep = { kind: 'page' | 'tap'; what: string; at: number };

const KEY = 'elayra.trail';
const OFF_KEY = 'elayra.trail.off';
const MAX = 40;

const read = (): TrailStep[] => {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const write = (steps: TrailStep[]) => {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(steps.slice(-MAX)));
  } catch {
    /* niente spazio o storage chiuso: pazienza */
  }
};

/** La persona può dire di no dal profilo. */
export function trailEnabled(): boolean {
  try {
    return window.localStorage.getItem(OFF_KEY) !== '1';
  } catch {
    return true;
  }
}
export function setTrailEnabled(on: boolean) {
  try {
    if (on) window.localStorage.removeItem(OFF_KEY);
    else {
      window.localStorage.setItem(OFF_KEY, '1');
      window.sessionStorage.removeItem(KEY);
    }
  } catch {
    /* ignora */
  }
}

export function recordStep(kind: TrailStep['kind'], what: string) {
  if (!trailEnabled()) return;
  const label = what.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!label) return;
  const steps = read();
  const last = steps[steps.length - 1];
  // Lo stesso passo ripetuto subito (doppio clic, rendering doppio) conta una volta.
  if (last && last.kind === kind && last.what === label && Date.now() - last.at < 1500) return;
  write([...steps, { kind, what: label, at: Date.now() }]);
}

/** I passi da mandare con il messaggio, con quanti secondi fa. Dopo, si cancellano. */
export function takeTrail(): { kind: TrailStep['kind']; what: string; ago: number }[] | undefined {
  const steps = read();
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* ignora */
  }
  if (!steps.length || !trailEnabled()) return undefined;
  const now = Date.now();
  return steps.map((s) => ({ kind: s.kind, what: s.what, ago: Math.max(0, Math.round((now - s.at) / 1000)) }));
}

const ROOMS: Record<string, string> = {
  path: 'Percorso',
  tarot: 'Tarocchi',
  plans: 'Piani',
  profile: 'Profilo',
  synchronicities: 'Sincronicità',
  collective: 'Collettivo',
  forge: 'Forgia',
  lore: 'Lore',
  diary: 'Diario',
};
const PATHS: Record<string, string> = {
  '/': 'Home',
  '/journal': 'Home con Elayra',
  '/diario': 'Diario',
  '/tarot': 'Tarocchi',
  '/gaming': 'Percorso',
  '/synchronicities': 'Sincronicità',
  '/forge': 'Forgia',
  '/collective': 'Collettivo',
  '/plans': 'Piani',
  '/profile': 'Profilo',
  '/lore': 'Lore (Specchio Quantico)',
  '/faq': 'Domande frequenti',
  '/privacy': 'Privacy',
  '/login': 'Accedi',
  '/register': 'Registrati',
};

/** Il nome di una pagina come lo direbbe una persona. */
export function pageName(pathname: string, search: string): string {
  const q = new URLSearchParams(search);
  const room = q.get('open');
  if (room) return ROOMS[room] || room;
  if (q.get('light') === '1') return 'Daily Light';
  return PATHS[pathname] || pathname;
}
