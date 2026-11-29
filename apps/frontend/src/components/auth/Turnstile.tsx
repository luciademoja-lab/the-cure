import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';

/**
 * Controllo anti-bot di Cloudflare (Turnstile).
 * Di solito è invisibile; se Cloudflare ha un dubbio mostra la casella "Non sono un robot".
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
}

export const Turnstile = forwardRef<TurnstileHandle, { onToken: (token: string | undefined) => void }>(
  function Turnstile({ onToken }, ref) {
    const { locale } = useTranslation();
    const box = useRef<HTMLDivElement>(null);
    const widget = useRef<string | null>(null);
    const cb = useRef(onToken);
    cb.current = onToken;

    useImperativeHandle(ref, () => ({
      reset: () => {
        cb.current(undefined);
        if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
      },
    }));

    useEffect(() => {
      if (!TURNSTILE_SITE_KEY || !box.current) return;
      let alive = true;
      loadScript()
        .then(() => {
          if (!alive || !box.current || !window.turnstile) return;
          widget.current = window.turnstile.render(box.current, {
            sitekey: TURNSTILE_SITE_KEY,
            appearance: 'interaction-only',
            theme: 'dark',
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
