import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n/I18nProvider';
import { dismissReward, openReward, pageByKey, Reward, useRewards } from '../../lib/discovery';
import { PageIcon } from './HomeOrbit';
import './chest.css';

type Stage = 'closed' | 'opening' | 'open';

/**
 * Ogni stanza sbloccata arriva come un premio: un forziere che brilla. Toccandolo si apre,
 * ne esce l'icona della stanza e i punti luce entrano nel totale. La "i" spiega a cosa servono.
 */
export function TreasureChest() {
  const rewards = useRewards();
  const reward = rewards[0];
  return reward ? <Chest key={reward.page} reward={reward} /> : null;
}

function Chest({ reward }: { reward: Reward }) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<Stage>('closed');
  const [total, setTotal] = useState<number | null>(null);
  const [info, setInfo] = useState(false);
  const [error, setError] = useState(false);
  const page = pageByKey(reward.page);
  const name = page ? t(page.label) : reward.page;

  const open = async () => {
    if (stage !== 'closed') return;
    setStage('opening');
    setError(false);
    try {
      const r = await openReward(reward.page);
      setTotal(r.lightPoints);
    } catch {
      setError(true);
    }
    window.setTimeout(() => setStage('open'), 650);
  };

  // Chiuderlo senza aprirlo non lo perde: tornerà alla prossima visita.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setHidden(true);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (hidden) return null;

  return (
    <div className="chest-backdrop" role="dialog" aria-modal="true" aria-label={t('chest.title')}>
      <div className={`chest-card is-${stage}`}>
        <p className="chest-kicker">{t('chest.kicker')}</p>
        <h2 className="chest-title">{stage === 'open' ? name : t('chest.title')}</h2>

        <button
          type="button"
          className="chest-button"
          onClick={() => void open()}
          disabled={stage !== 'closed'}
          aria-label={t('chest.open')}
        >
          <span className="chest-rays" aria-hidden="true" />
          <span className="chest-prize" aria-hidden="true">
            <span className="chest-prize-medal">
              <PageIcon page={reward.page} size={30} />
            </span>
          </span>
          <svg className="chest-svg" viewBox="0 0 120 100" aria-hidden="true">
            <defs>
              <linearGradient id="chest-wood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#9a5f2a" />
                <stop offset="1" stopColor="#5e3514" />
              </linearGradient>
              <linearGradient id="chest-gold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff1c2" />
                <stop offset="0.5" stopColor="#e6b956" />
                <stop offset="1" stopColor="#a8762a" />
              </linearGradient>
            </defs>
            {/* Il corpo */}
            <rect x="14" y="48" width="92" height="44" rx="6" fill="url(#chest-wood)" stroke="#3d220c" strokeWidth="1.5" />
            <rect x="14" y="48" width="92" height="7" fill="url(#chest-gold)" />
            <rect x="26" y="48" width="7" height="44" fill="url(#chest-gold)" />
            <rect x="87" y="48" width="7" height="44" fill="url(#chest-gold)" />
            <rect x="52" y="56" width="16" height="18" rx="3" fill="url(#chest-gold)" stroke="#7a521b" strokeWidth="1" />
            <circle cx="60" cy="63" r="2.4" fill="#3d220c" />
            <path d="M60 64.5v5" stroke="#3d220c" strokeWidth="1.6" strokeLinecap="round" />
            {/* Il coperchio, che si apre */}
            <g className="chest-lid">
              <path d="M14 48V36c0-12 20-20 46-20s46 8 46 20v12Z" fill="url(#chest-wood)" stroke="#3d220c" strokeWidth="1.5" />
              <path d="M26 48V30c0-7 3-10 7-11v29Z" fill="url(#chest-gold)" />
              <path d="M94 48V30c0-7-3-10-7-11v29Z" fill="url(#chest-gold)" />
              <path d="M14 44h92v4H14Z" fill="url(#chest-gold)" />
            </g>
          </svg>
        </button>

        {stage === 'closed' && <p className="chest-hint">{t('chest.tap')}</p>}
        {stage === 'open' && (
          <div className="chest-result">
            {error ? (
              <p className="chest-hint">{t('chest.error')}</p>
            ) : (
              <>
                <p className="chest-points">
                  +{reward.points} <span>{t('chest.points')}</span>
                  <button type="button" className="chest-info" onClick={() => setInfo((v) => !v)} aria-expanded={info} aria-label={t('chest.infoLabel')}>
                    i
                  </button>
                </p>
                {total !== null && <p className="chest-total">{t('chest.total', { points: total })}</p>}
                {info && <p className="chest-info-text">{t('chest.info')}</p>}
              </>
            )}
            <button type="button" className="chest-continue" onClick={() => (error ? setHidden(true) : dismissReward(reward.page))}>
              {t('chest.continue')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
