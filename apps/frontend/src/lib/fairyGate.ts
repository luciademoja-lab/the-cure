import { useSyncExternalStore } from 'react';
import type { AccountContextValue } from '../contexts/AccountContext';

/**
 * La fata vive sopra tutte le pagine, fuori dai controlli d'accesso di ognuna.
 * Il controllo d'accesso (SecurityGate) le dice qui quando la persona è entrata davvero,
 * e le passa il suo account (nome, piano) per usarlo nella conversazione.
 */
type GateState = { uid: string | null } & AccountContextValue;

let state: GateState = { uid: null, account: null, refresh: async () => {} };
const listeners = new Set<() => void>();

export function setFairyGate(next: Partial<GateState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function useFairyGate(): GateState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state
  );
}
