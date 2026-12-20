import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { apiPost } from '../../lib/api';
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

/** E17 · Dopo una scelta su un promemoria: si può lasciare due parole, oppure niente. */
export function NudgeComment({ choice, onClose }: { choice: { kind: Nudge['kind']; choice: 'done' | 'later' | 'off' }; onClose: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const comment = text.trim();
    if (!comment) return onClose();
    setBusy(true);
    setFailed(false);
    try {
      await apiPost('/api/nudges/feedback', { ...choice, comment });
    } catch {
      // Non salvato: niente «Grazie», il testo resta nel campo per riprovare.
      setFailed(true);
      setBusy(false);
      return;
    }
    setBusy(false);
    setSent(true);
    window.setTimeout(onClose, 1500);
  };
  if (sent) return <p className="nudge-comment-thanks" role="status">{t('nudge.thanks')}</p>;
  return (
    <form
      className="nudge-comment"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label htmlFor="nudge-comment-text">{t(`nudge.chosen.${choice.choice}`)} {t('nudge.commentLabel')}</label>
      <input id="nudge-comment-text" value={text} maxLength={600} onChange={(e) => setText(e.target.value)} />
      <button type="submit" disabled={busy}>{t('nudge.commentSend')}</button>
      <button type="button" className="is-quiet" onClick={onClose}>
        {t('nudge.commentSkip')}
      </button>
      {failed && (
        <p className="nudge-comment-error" role="alert">
          {t('nudge.commentFailed')}
        </p>
      )}
    </form>
  );
}


/**
 * E17 · Il pannello dei promemoria: quelli di adesso, ognuno con Fatto, Più tardi, Non mi serve più
 * e un commento facoltativo. Le stesse scelte della nuvoletta, in un posto solo.
 */
export function NudgePanel({ nudges, onChange }: { nudges: Nudge[]; onChange?: () => void }) {
  const { t } = useTranslation();
  const [, bump] = useState(0);
  const [chosen, setChosen] = useState<{ kind: Nudge['kind']; choice: 'done' | 'later' | 'off' } | null>(null);
  const shown = nudges.filter((n) => !isSnoozed(n) && !isOff(n.kind));
  const choose = (n: Nudge, choice: 'done' | 'later' | 'off') => {
    if (choice === 'off') turnOff(n.kind);
    else snoozeNudge(n);
    setChosen({ kind: n.kind, choice });
    bump((x) => x + 1);
    onChange?.();
  };
  if (!shown.length && !chosen) return <p className="nudge-panel-empty">{t('nudgePanel.empty')}</p>;
  return (
    <div className="nudge-panel">
      <ul>
        {shown.map((n) => (
          <li key={`${n.kind}-${n.day}`}>
            <p>{t(`nudge.${n.kind}`)}</p>
            <div className="nudge-panel-actions">
              <button type="button" onClick={() => choose(n, 'done')}>{t('nudge.doneIt')}</button>
              <button type="button" onClick={() => choose(n, 'later')}>{t('nudge.skip')}</button>
              <button type="button" onClick={() => choose(n, 'off')}>{t('nudge.off')}</button>
            </div>
          </li>
        ))}
      </ul>
      {chosen && <NudgeComment choice={chosen} onClose={() => setChosen(null)} />}
    </div>
  );
}
