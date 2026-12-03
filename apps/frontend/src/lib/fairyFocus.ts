import { useEffect, useSyncExternalStore } from 'react';

/**
 * Dove deve andare la lucina di Elayra in una pagina, e cosa dice lì.
 * Le pagine non spiegano con testi: indicano il punto che conta e lasciano parlare lei.
 */
export type FairyFocus = { selector: string; text: string; key: string };

let current: FairyFocus | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getFairyFocus = () => current;

export function setFairyFocus(focus: FairyFocus | null) {
  current = focus;
  emit();
}

export function useFairyFocusState(): FairyFocus | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null
  );
}

/** Da una pagina: "guarda qui". Si toglie da solo quando la pagina se ne va o il punto cambia. */
export function useFairyPoint(focus: FairyFocus | null) {
  const key = focus ? `${focus.key}|${focus.selector}|${focus.text}` : '';
  useEffect(() => {
    setFairyFocus(focus);
    return () => {
      if (current && focus && current.key === focus.key) setFairyFocus(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
