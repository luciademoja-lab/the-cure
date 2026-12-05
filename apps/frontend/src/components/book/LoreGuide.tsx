import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { PART_SIGNS, PartSign } from './BookReader';

const NEVER_KEY = 'elayra.loreGuide.never';
const SEEN_KEY = 'elayra.loreGuide.seen';

const get = (store: 'local' | 'session', key: string) => {
  try {
    return (store === 'local' ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null;
  }
};
const set = (store: 'local' | 'session', key: string) => {
  try {
    (store === 'local' ? window.localStorage : window.sessionStorage).setItem(key, '1');
  } catch {
    /* ignora */
  }
};

/** Se il messaggio va mostrato da solo, entrando nel libro. */
export function loreGuideDue() {
  return get('local', NEVER_KEY) !== '1' && get('session', SEEN_KEY) !== '1';
}

/**
 * Elayra spiega come leggere Specchio Quantico: le tre parti di ogni capitolo, punto, cerchio e triangolo.
 * Compare entrando nel libro; "Non mostrarlo più" lo spegne per sempre (si riapre da "Come leggere").
 */
export function LoreGuide({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(0);
  const lines = [t('loreGuide.hello'), ...PART_SIGNS.map((p) => t(`${p.key}Guide`)), t('loreGuide.order'), t('loreGuide.care')];

  // Le righe arrivano una alla volta, come se Elayra le stesse scrivendo (subito tutte se si preferisce meno movimento).
  useEffect(() => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (calm) {
      setShown(lines.length);
      return;
    }
    if (shown >= lines.length) return;
    const id = window.setTimeout(() => setShown((n) => n + 1), shown === 0 ? 250 : 900);
    return () => window.clearTimeout(id);
  }, [shown, lines.length]);

  const close = (never: boolean) => {
    set('session', SEEN_KEY);
    if (never) set('local', NEVER_KEY);
    onClose();
  };

  return (
    <aside className="lore-guide" role="dialog" aria-modal="false" aria-labelledby="lore-guide-from">
      <p className="lore-guide-from" id="lore-guide-from">
        <span className="lore-guide-star" aria-hidden="true" />
        {t('loreGuide.from')}
      </p>
      <div className="lore-guide-text" aria-live="polite">
        {lines.slice(0, shown).map((line, i) => {
          const part = i >= 1 && i <= 3 ? PART_SIGNS[i - 1] : null;
          return (
            <p key={i} className={part ? 'lore-guide-part' : undefined}>
              {part && (
                <span className="lore-guide-sign" aria-hidden="true">
                  <PartSign sign={part.sign} />
                </span>
              )}
              <span>{line}</span>
            </p>
          );
        })}
      </div>
      <div className="lore-guide-actions">
        <button type="button" className="lore-guide-go" onClick={() => close(false)}>
          {t('loreGuide.start')}
        </button>
        <button type="button" className="lore-guide-never" onClick={() => close(true)}>
          {t('loreGuide.never')}
        </button>
      </div>
    </aside>
  );
}
