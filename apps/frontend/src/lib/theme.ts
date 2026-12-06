import { useEffect, useState } from 'react';

/**
 * Il colore dell'app: ambra (notte calda, come la home di chi visita) o crema (luce chiara).
 * Lo sceglie la persona, vale per tutto il sito, prima e dopo l'accesso. Si ricorda su questo dispositivo.
 */
export type Theme = 'ambra' | 'crema';
const KEY = 'elayra.theme';
export const DEFAULT_THEME: Theme = 'ambra';

export function readTheme(): Theme {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'crema' || v === 'ambra' ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('theme-ambra', theme === 'ambra');
  root.classList.toggle('theme-crema', theme === 'crema');
  // La barra del browser sul telefono prende il colore del tema.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'ambra' ? '#15110c' : '#efe9e0');
}

const listeners = new Set<(t: Theme) => void>();

export function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(KEY, theme);
  } catch {
    /* navigazione privata: vale per questa visita */
  }
  applyTheme(theme);
  listeners.forEach((l) => l(theme));
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, set] = useState<Theme>(readTheme);
  useEffect(() => {
    listeners.add(set);
    return () => {
      listeners.delete(set);
    };
  }, []);
  return [theme, setTheme];
}
