import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { pageName, recordStep } from '../lib/trail';

/** Prende nota delle pagine e dei pulsanti toccati (vedi lib/trail). Non mostra niente. */
export function TrailWatcher() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    recordStep('page', pageName(pathname, search));
  }, [pathname, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('button, a, [role="button"], [role="tab"], summary');
      // Mai dentro le caselle dove si scrive: il testo resta della persona.
      if (!el || el.closest('textarea, input, [contenteditable="true"], .fairy-input-row, .guest-console, [data-trail="off"]')) return;
      const label = el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.textContent || '';
      recordStep('tap', label);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return null;
}
