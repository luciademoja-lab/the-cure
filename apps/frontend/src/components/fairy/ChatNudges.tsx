import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiGet } from '../../lib/api';
import { pageByKey } from '../../lib/discovery';
import { useTranslation } from '../../i18n/I18nProvider';

export type Nudge = { kind: 'morning' | 'evening' | 'tarot' | 'diary'; page: string; day: string };

/** "Ignora" non cancella il momento: la Daily Light torna dopo qualche ora, carte e diario restano per quel giorno. */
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

function snooze(n: Nudge) {
  try {
    window.localStorage.setItem(KEY(n), String(Date.now()));
  } catch {
    /* senza storage resta nascosto solo fino al prossimo controllo */
  }
}

/**
 * I momenti fissi della giornata (intenzione, chiusura, carte, pagina di diario) come piccoli avvisi in chat,
 * fuori dai messaggi di Elayra: "Vai" apre la pagina, "Ignora" li mette da parte.
 */
export function ChatNudges({ refreshKey, onGo, onOpen }: { refreshKey?: unknown; onGo?: () => void; onOpen?: (key: string, kind: Nudge['kind']) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [nudges, setNudges] = useState<Nudge[]>([]);

  const load = useCallback(() => {
    apiGet<{ nudges: Nudge[] }>('/api/nudges')
      .then((r) => setNudges((r.nudges || []).filter((n) => !isSnoozed(n))))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [load, refreshKey]);

  const shown = nudges[0];
  if (!shown) return null;
  const page = pageByKey(shown.page);

  return (
    <div className="chat-nudge" role="status">
      <span className="chat-nudge-dot" aria-hidden="true" />
      <p className="chat-nudge-text">{t(`nudge.${shown.kind}`)}</p>
      <div className="chat-nudge-actions">
        {page && (
          <button
            type="button"
            className="chat-nudge-go"
            onClick={() => {
              if (onOpen) return onOpen(page.key, shown.kind);
              onGo?.();
              navigate(page.path);
            }}
          >
            {t('nudge.go')}
          </button>
        )}
        <button
          type="button"
          className="chat-nudge-skip"
          onClick={() => {
            snooze(shown);
            setNudges((list) => list.filter((n) => n !== shown));
          }}
        >
          {t('nudge.skip')}
        </button>
      </div>
    </div>
  );
}
