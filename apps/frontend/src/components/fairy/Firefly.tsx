import { CSSProperties } from 'react';
import type { FairyPose } from './fairySignals';

/**
 * Elayra come lucciola: un punto di luce che fluttua piano e pulsa lento.
 * Il colore del luccichio segue lo stato d'animo che Elayra segnala nelle risposte.
 * Solo colori chiari e caldi: niente tinte scure.
 */
const GLOW: Record<FairyPose, { core: string; halo: string; speed: number; bright: number }> = {
  sleep: { core: '#fff1c4', halo: '#f4c96a', speed: 5.5, bright: 0.45 },
  stretch: { core: '#fffbe8', halo: '#ffd77a', speed: 1.6, bright: 1.25 },
  serene: { core: '#fff6d8', halo: '#f6cf6e', speed: 3.6, bright: 0.9 },
  happy: { core: '#fffbd0', halo: '#ffd23f', speed: 2.4, bright: 1.1 },
  sad: { core: '#f2f8ff', halo: '#a9cdf5', speed: 4.8, bright: 0.75 },
  compassion: { core: '#fff2f4', halo: '#f7b3c4', speed: 3.8, bright: 0.95 },
  curious: { core: '#f2fff9', halo: '#8fe3c9', speed: 2.8, bright: 1 },
  energetic: { core: '#fff8e6', halo: '#ffb35c', speed: 1.8, bright: 1.2 },
  think: { core: '#f8f3ff', halo: '#c9b5f5', speed: 3, bright: 0.9 },
  yogi: { core: '#fff7e2', halo: '#efd393', speed: 4.6, bright: 0.8 },
  listen: { core: '#fff6d8', halo: '#f6cf6e', speed: 3.2, bright: 0.95 },
  wave: { core: '#fffbe8', halo: '#f6cf6e', speed: 2.2, bright: 0.7 },
};

export function Firefly({ pose, className = '' }: { pose: FairyPose; className?: string }) {
  const g = GLOW[pose] ?? GLOW.serene;
  const style = {
    '--ff-core': g.core,
    '--ff-halo': g.halo,
    '--ff-speed': `${g.speed}s`,
    '--ff-bright': g.bright,
  } as CSSProperties;
  return (
    <div className={`firefly firefly-${pose} ${className}`} style={style} aria-hidden="true">
      <div className="firefly-drift">
        <span className="firefly-halo" />
        <span className="firefly-glow" />
        <span className="firefly-core" />
      </div>
    </div>
  );
}
