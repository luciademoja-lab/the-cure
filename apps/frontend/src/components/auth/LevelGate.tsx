import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../i18n/I18nProvider';
import { loadDiscovery, lockedLevel, useLevels, type PageKey } from '../../lib/discovery';

/**
 * Una stanza che si apre con un livello del Percorso. Non è cancellata: chi ci arriva prima
 * (per esempio da un vecchio link) trova scritto a che livello si apre e come arrivarci.
 */
export function LevelGate({ page, children }: { page: PageKey | 'lore'; children: ReactNode }) {
  const { t } = useTranslation();
  const levels = useLevels();
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (levels || tried) return;
    void loadDiscovery().finally(() => setTried(true));
  }, [levels, tried]);

  // Finché non si sa il livello non si mostra niente; se non si riesce a saperlo, la stanza decide da sé.
  if (!levels && !tried) return null;
  const need = lockedLevel(levels, page);
  if (!need) return <>{children}</>;

  return (
    <main className="level-gate">
      <p className="level-gate-mark" aria-hidden="true">
        ◯
      </p>
      <h1>{t('levelGate.title', { level: need, name: t(`levelGate.name.${need}`) })}</h1>
      <p>{t('levelGate.body')}</p>
      <div className="level-gate-actions">
        <Link to="/journal" className="level-gate-main">
          {t('levelGate.toElayra')}
        </Link>
        <Link to="/gaming" className="level-gate-quiet">
          {t('levelGate.toPath')}
        </Link>
      </div>
    </main>
  );
}
