import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';

/**
 * Controllo anti-bot di Cloudflare (Turnstile).
 * Sempre visibile: mostra "Verifica in corso…" e poi la spunta; se Cloudflare ha un dubbio chiede un clic.
 * Senza VITE_TURNSTILE_SITE_KEY non si mostra nulla e il token resta vuoto.
 */
export const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error('turnstile'));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

export interface TurnstileHandle {
  /** Ogni token vale una volta sola: dopo un tentativo si chiede un token nuovo. */
  reset: () => void;
  /** Aspetta il token (il controllo invisibile impiega un secondo o due). undefined se non arriva in tempo. */
  getToken: (timeoutMs?: number) => Promise<string | undefined>;
}

export const Turnstile = forwardRef<TurnstileHandle, { onToken: (token: string | undefined) => void }>(
  function Turnstile({ onToken }, ref) {
    const { locale } = useTranslation();
    const box = useRef<HTMLDivElement>(null);
    const widget = useRef<string | null>(null);
    const cb = useRef(onToken);
    const token = useRef<string | undefined>(undefined);
    const waiters = useRef<((t: string | undefined) => void)[]>([]);
    const setToken = (t: string | undefined) => {
      token.current = t;
      onToken(t);
      if (t) {
        waiters.current.forEach((w) => w(t));
        waiters.current = [];
      }
    };
    cb.current = setToken;

    useImperativeHandle(ref, () => ({
      reset: () => {
        cb.current(undefined);
        if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
      },
      getToken: (timeoutMs = 10000) =>
        token.current
          ? Promise.resolve(token.current)
          : new Promise((resolve) => {
              const done = (t: string | undefined) => {
                window.clearTimeout(timer);
                resolve(t);
              };
              const timer = window.setTimeout(() => {
                waiters.current = waiters.current.filter((w) => w !== done);
                resolve(undefined);
              }, timeoutMs);
              waiters.current.push(done);
            }),
    }));

    useEffect(() => {
      if (!TURNSTILE_SITE_KEY || !box.current) return;
      let alive = true;
      loadScript()
        .then(() => {
          if (!alive || !box.current || !window.turnstile) return;
          widget.current = window.turnstile.render(box.current, {
            sitekey: TURNSTILE_SITE_KEY,
            // Sempre visibile: chi accede vede "Verifica in corso…" e poi la spunta, così capisce cosa succede.
            appearance: 'always',
            // Il riquadro largo vuole almeno 300px: su telefoni stretti si usa quello compatto, così non esce dalla scheda.
            size: box.current.clientWidth < 300 ? 'compact' : 'flexible',
            theme: 'light',
            language: locale === 'it' ? 'it' : 'en',
            callback: (t: string) => cb.current(t),
            'expired-callback': () => cb.current(undefined),
            'error-callback': () => cb.current(undefined),
          });
        })
        .catch(() => cb.current(undefined));
      return () => {
        alive = false;
        if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
        widget.current = null;
      };
    }, [locale]);

    if (!TURNSTILE_SITE_KEY) return null;
    return <div ref={box} className="turnstile-box" />;
  }
);
