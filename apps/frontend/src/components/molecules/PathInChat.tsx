import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { apiGet, apiPost } from '../../lib/api';
import { loadDiscovery } from '../../lib/discovery';
import { isToolKey } from '../path-games/PathGame';
import type { ElayraPart } from './ElayraBubbles';
import '../../pages/path.css';

const INGREDIENTS = ['pace', 'salute', 'relazioni', 'liberta', 'obiettivi', 'conoscenza', 'realizzazione'];
const DECLINED = 'elayra.milestone.declined';

type PathMilestones = { ingredients: { key: string; milestones: { text: string }[] }[] };

const declined = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(DECLINED) || '[]');
  } catch {
    return [];
  }
};
const keyOf = (m: { ingredient: string; text: string }) => `${m.ingredient}|${m.text}`;

/**
 * Elayra riconosce un traguardo vero: la persona decide se segnarlo nel Percorso.
 * Se è già segnato (o ha detto "non ancora") la carta lo dice e non chiede di nuovo.
 */
export function MilestoneAsk({ ingredient, text }: { ingredient: string; text: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'loading' | 'ask' | 'saved' | 'won' | 'declined'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (declined().includes(keyOf({ ingredient, text }))) {
      setState('declined');
      return;
    }
    apiGet<PathMilestones>('/api/progress')
      .then((p) => {
        const saved = p.ingredients.find((i) => i.key === ingredient)?.milestones.some((m) => m.text === text);
        if (active) setState(saved ? 'saved' : 'ask');
      })
      .catch(() => active && setState('ask'));
    return () => {
      active = false;
    };
  }, [ingredient, text]);

  if (!INGREDIENTS.includes(ingredient) || state === 'loading') return null;

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await apiPost<{ newIngredient: boolean }>('/api/milestones', { ingredient, text });
      setState(r.newIngredient ? 'won' : 'saved');
      // Un ingrediente nuovo può aprire stanze (Collettivo, Forgia): il menu si aggiorna.
      if (r.newIngredient) void loadDiscovery();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setBusy(false);
    }
  };
  const decline = () => {
    try {
      window.localStorage.setItem(DECLINED, JSON.stringify([...declined(), keyOf({ ingredient, text })].slice(-50)));
    } catch {
      /* ignora */
    }
    setState('declined');
  };

  return (
    <div className={`path-milestone is-${state}`}>
      <p className="path-milestone-kind">
        <span className="path-milestone-star" aria-hidden="true" />
        {t('milestone.kind', { ingredient: t(`ingredient.${ingredient}`) })}
      </p>
      <p className="path-milestone-text">{text}</p>
      {state === 'ask' && (
        <div className="chat-page-buttons">
          <button type="button" className="chat-page-button" disabled={busy} onClick={() => void confirm()}>
            {t('milestone.confirm')}
          </button>
          <button type="button" className="chat-page-button is-quiet" disabled={busy} onClick={decline}>
            {t('milestone.notYet')}
          </button>
        </div>
      )}
      {state === 'won' && (
        <p className="path-milestone-done" role="status">
          {t('milestone.won', { ingredient: t(`ingredient.${ingredient}`) })}
        </p>
      )}
      {state === 'saved' && (
        <p className="path-milestone-done" role="status">
          {t('milestone.saved')}
        </p>
      )}
      {state === 'declined' && <p className="path-milestone-done">{t('milestone.declined')}</p>}
      {error && <span className="error-message">{error}</span>}
    </div>
  );
}

/** Ciò che del Percorso arriva dentro un messaggio di Elayra: traguardo, impegno di oggi, strumento da provare. */
export function PathInChat({ part, onGame }: { part: ElayraPart; onGame: (key: string, text: string) => void }) {
  const { t } = useTranslation();
  const games = (part.games || []).filter((g) => isToolKey(g.key));
  return (
    <>
      {part.scene?.end && (
        <p className="chat-scene is-end" role="status">
          {t('scene.end')}
        </p>
      )}
      {part.scene?.start && (
        <p className="chat-scene" role="status">
          <span className="chat-scene-label">{t('scene.label')}</span> {part.scene.start}
          <span className="chat-scene-hint">{t('scene.hint')}</span>
        </p>
      )}
      {part.milestone && <MilestoneAsk ingredient={part.milestone.ingredient} text={part.milestone.text} />}
      {part.commitment && (
        <p className="path-commitment">
          <span className="path-commitment-label">{t('commitment.today')}</span>
          <span className="path-commitment-text">{part.commitment}</span>
        </p>
      )}
      {games.length > 0 && (
        <div className="chat-page-buttons">
          {games.map((g) => (
            <button key={g.key} type="button" className="chat-page-button path-tool-button" onClick={() => onGame(g.key, g.text)}>
              {t('tool.try', { name: t(`tool.${g.key}`) })}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
