import { useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';
import { useTranslation } from '../../i18n/I18nProvider';

type Today = { morning: boolean; evening: boolean };
export type Step = { kind: 'morning' | 'evening'; at: Date | null; tomorrow: boolean };

/** Le ore della Daily Light: l'intenzione dalle 5, la chiusura dalle 17 (fino alle 4 di notte). */
const MORNING_FROM = 5;
const EVENING_FROM = 17;

/**
 * Qual è il prossimo passo e quando si apre. `at` è null se si può fare adesso.
 * Funzione pura, così si prova facilmente.
 */
export function nextStep(today: Today, now = new Date()): Step {
  const h = now.getHours();
  const at = (hour: number, addDays = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + addDays);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const night = h < 4;
  const eveningTime = h >= EVENING_FROM || night;
  if (night && !today.evening) return { kind: 'evening', at: null, tomorrow: false };
  if (night) return { kind: 'morning', at: at(MORNING_FROM), tomorrow: false };
  if (!eveningTime && h < MORNING_FROM) return { kind: 'morning', at: at(MORNING_FROM), tomorrow: false };
  if (!eveningTime && !today.morning) return { kind: 'morning', at: null, tomorrow: false };
  if (!eveningTime) return { kind: 'evening', at: at(EVENING_FROM), tomorrow: false };
  if (!today.evening) return { kind: 'evening', at: null, tomorrow: false };
  return { kind: 'morning', at: at(MORNING_FROM, 1), tomorrow: true };
}

function localDayString(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "tra 2 h 14 min", "tra 9 min" */
export function untilLabel(ms: number, t: (k: string, p?: Record<string, string | number>) => string): string {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return t('nextStep.inMinutes', { m });
  return m === 0 ? t('nextStep.inHours', { h }) : t('nextStep.inHoursMinutes', { h, m });
}

/** Sulla fontana: il prossimo passo e quanto manca. Se è il momento, toccandolo si scrive con Elayra. */
export function NextStep({ refreshKey, onStart }: { refreshKey?: unknown; onStart: (kind: 'morning' | 'evening') => void }) {
  const { t } = useTranslation();
  const [today, setToday] = useState<Today | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    apiGet<{ morning: unknown; evening: unknown }>(`/api/rituals?day=${localDayString()}`)
      .then((r) => setToday({ morning: Boolean(r.morning), evening: Boolean(r.evening) }))
      .catch(() => undefined);
  }, [refreshKey]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const [hiddenKey, setHiddenKey] = useState<string | null>(() => readHidden());
  if (!today) return null;
  const step = nextStep(today, now);
  const name = t(step.kind === 'morning' ? 'nextStep.morning' : 'nextStep.evening');
  const ready = step.at === null;
  // Chiuso con la ×: resta nascosto per quel momento della giornata, torna con il successivo.
  const key = `${localDayString()}.${step.kind}`;
  if (hiddenKey === key) return null;
  const hide = () => {
    try {
      window.sessionStorage.setItem(HIDDEN, key);
    } catch {
      /* senza storage resta nascosto finché la pagina è aperta */
    }
    setHiddenKey(key);
  };

  return (
    <div className={`next-step ${ready ? 'is-ready' : ''}`} aria-live="polite">
      <button type="button" className="next-step-main" onClick={() => ready && onStart(step.kind)} disabled={!ready}>
        <span className="next-step-dot" aria-hidden="true" />
        <span className="next-step-label">{t('nextStep.label')}</span>
        <span className="next-step-name">{name}</span>
        <span className="next-step-when">{ready ? t('nextStep.now') : untilLabel(step.at!.getTime() - now.getTime(), t)}</span>
      </button>
      <button type="button" className="next-step-close" onClick={hide} aria-label={t('nextStep.hide')} title={t('nextStep.hide')}>
        ×
      </button>
    </div>
  );
}

const HIDDEN = 'elayra.nextStep.hidden';
function readHidden(): string | null {
  try {
    return window.sessionStorage.getItem(HIDDEN);
  } catch {
    return null;
  }
}
