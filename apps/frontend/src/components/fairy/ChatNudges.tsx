import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';

export type Nudge = { kind: 'morning' | 'evening' | 'tarot' | 'diary'; page: string; day: string };

/** "Più tardi" non cancella il momento: la Daily Light torna dopo qualche ora, carte e diario restano per quel giorno. */
const SNOOZE_MS: Record<Nudge['kind'], number | null> = { morning: 3 * 3600 * 1000, evening: 3 * 3600 * 1000, tarot: null, diary: null };
const KEY = (n: Nudge) => `elayra.nudge.${n.kind}.${n.day}`;

export function isSnoozed(n: Nudge, now = Date.now()): boolean {
  try {
    const at = Number(window.localStorage.getItem(KEY(n)));
    if (!at) return false;
    const snooze = SNOOZE_MS[n.kind];
    return snooze === null ? true : now - at < snooze;
  } catch {
    return false;
  }
}

/** E17 · «Non mi serve più»: quel tipo di promemoria non torna più, in questo browser. */
const OFF = (kind: Nudge['kind']) => `elayra.nudge.off.${kind}`;
export function isOff(kind: Nudge['kind']): boolean {
  try {
    return window.localStorage.getItem(OFF(kind)) === '1';
  } catch {
    return false;
  }
}
export function turnOff(kind: Nudge['kind']) {
  try {
    window.localStorage.setItem(OFF(kind), '1');
  } catch {
    /* senza storage vale solo per ora */
  }
}

export function snoozeNudge(n: Nudge) {
  try {
    window.localStorage.setItem(KEY(n), String(Date.now()));
  } catch {
    /* senza storage resta nascosto solo fino al prossimo controllo */
  }
}

/**
 * I momenti fissi della giornata (intenzione, chiusura, carte, pagina di diario).
 * Non sono più avvisi a parte: è Elayra a dirli, come un messaggio nella sua nuvoletta.
 */
export function useNudges(refreshKey?: unknown) {
  const [nudges, setNudges] = useState<Nudge[]>([]);

  const load = useCallback(() => {
    apiGet<{ nudges: Nudge[] }>('/api/nudges')
      .then((r) => setNudges((r.nudges || []).filter((n) => !isSnoozed(n) && !isOff(n.kind))))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [load, refreshKey]);

  /** Detto una volta, non si ripete finché non torna il suo momento. */
  const done = useCallback((n: Nudge) => {
    snoozeNudge(n);
    setNudges((list) => list.filter((x) => x !== n));
  }, []);

  return { next: nudges[0] as Nudge | undefined, done };
}
