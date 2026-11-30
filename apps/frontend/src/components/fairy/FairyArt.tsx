import { CSSProperties, useEffect, useId, useRef } from 'react';
import type { FairyPose } from './fairySignals';

/**
 * Elayra come piccola fata dorata, disegnata a mano in SVG.
 * È uno "scheletro": testa, braccia, gambe e ali ruotano attorno alle loro articolazioni,
 * e ogni posa è solo un insieme di angoli. Cambiando posa, il corpo scivola da una all'altra.
 * Per cambiare disegno basta sostituire questo file: fuori si usano solo `pose` e `talking`.
 */

type Joints = {
  root: number; // inclinazione di tutto il corpo
  x: number;
  y: number;
  head: number;
  lU: number; // braccio sinistro (di chi guarda): spalla
  lF: number; // gomito
  rU: number;
  rF: number;
  wings: number; // 1 = aperte, meno = chiuse
  glow: number;
  eyes: 'open' | 'closed' | 'up' | 'soft';
  mouth: 'smile' | 'big' | 'sad' | 'small' | 'o';
  /** La veste: lunga in piedi, raccolta quando è seduta. */
  seated?: boolean;
};

const BASE: Joints = {
  root: 0, x: 0, y: 0, head: 0,
  lU: 8, lF: -12, rU: -8, rF: 12,
  wings: 1, glow: 0.8, eyes: 'open', mouth: 'smile',
};

export const POSES: Record<FairyPose, Joints> = {
  serene: BASE,
  sleep: {
    ...BASE, root: -82, x: 6, y: 28, head: -12,
    lU: -12, lF: -138, rU: 14, rF: 138,
    wings: 0.55, glow: 0.34, eyes: 'closed', mouth: 'small',
  },
  stretch: {
    ...BASE, y: -6, head: -4,
    lU: 168, lF: 6, rU: -168, rF: -6,
    wings: 1.2, glow: 1.5, eyes: 'open', mouth: 'o',
  },
  happy: {
    ...BASE, y: -3, head: -6,
    lU: 68, lF: 22, rU: -68, rF: -22,
    wings: 1.12, glow: 1.15, mouth: 'big',
  },
  sad: {
    ...BASE, y: 6, head: 10,
    lU: 5, lF: -37, rU: -5, rF: 37,
    wings: 0.72, glow: 0.45, eyes: 'soft', mouth: 'sad',
  },
  compassion: {
    ...BASE, y: 2, head: -9,
    lU: 15, lF: -141, rU: -15, rF: 141,
    wings: 0.95, glow: 1, eyes: 'soft', mouth: 'smile',
  },
  curious: {
    ...BASE, root: 3, head: 13,
    lU: 34, lF: -96, rU: 79, rF: 144,
    wings: 1.05, glow: 0.9, eyes: 'open', mouth: 'small',
  },
  energetic: {
    ...BASE, root: -5, y: -8, head: -6,
    lU: 150, lF: -14, rU: -150, rF: 14,
    wings: 1.22, glow: 1.3, mouth: 'big',
  },
  think: {
    ...BASE, head: 8,
    lU: -22, lF: -92, rU: 79, rF: 144,
    wings: 0.95, glow: 0.85, eyes: 'up', mouth: 'small',
  },
  yogi: {
    ...BASE, y: 24, head: 0,
    lU: 25, lF: -12, rU: -25, rF: 12,
    wings: 0.9, glow: 0.75, eyes: 'closed', mouth: 'smile', seated: true,
  },
  listen: {
    ...BASE, head: 8,
    lU: 10, lF: -32, rU: -10, rF: 32,
    wings: 1, glow: 0.85, eyes: 'open', mouth: 'smile',
  },
  wave: {
    ...BASE, head: -7,
    lU: 8, lF: -18, rU: -150, rF: -28,
    wings: 1.08, glow: 1, eyes: 'open', mouth: 'big',
  },
};

/** Rotazione attorno a un'articolazione (coordinate del disegno). */
const rot = (deg: number, ox: number, oy: number): CSSProperties => ({
  transform: `rotate(${deg}deg)`,
  transformOrigin: `${ox}px ${oy}px`,
});

/** Capelli sottili: tante ciocche leggere, sempre uguali. */
const STRANDS = Array.from({ length: 22 }, (_, i) => {
  const side = i % 2 ? 1 : -1;
  const k = Math.floor(i / 2);
  const startX = 100 + side * (2 + k * 0.85);
  const outX = 100 + side * (9.5 + k * 0.55);
  const end = 128 + ((i * 37) % 30);
  const sway = side * (2 + (k % 4));
  return `M${startX} 36.5 C ${outX + side * 1.5} 42, ${outX} 70, ${outX + sway * 0.4} 95 S ${outX + sway} ${end - 12}, ${outX + sway * 0.6} ${end}`;
});

type Props = {
  pose: FairyPose;
  /** La bocca si muove mentre scrive. */
  talking?: boolean;
  className?: string;
  /** Quanta polvere dorata le gira attorno (0 = niente). */
  sparkle?: number;
};

export function FairyArt({ pose, talking = false, className = '', sparkle = 1 }: Props) {
  const j = POSES[pose] ?? BASE;
  const uid = useId().replace(/:/g, '');
  const g = (name: string) => `fa-${name}-${uid}`;
  const url = (name: string) => `url(#${g(name)})`;

  return (
    <div className={`fairy-art fairy-pose-${pose} ${talking ? 'is-talking' : ''} ${className}`} style={{ ['--glow' as string]: j.glow }}>
      <FairyDust intensity={sparkle * (pose === 'sleep' ? 0.35 : pose === 'energetic' || pose === 'happy' ? 1.8 : 1)} />
      <svg viewBox="0 0 200 240" className="fairy-svg" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={g('aura')} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff4c8" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#f6cf6a" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f0b440" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={g('skin')} cx="45%" cy="35%" r="75%">
            <stop offset="0%" stopColor="#fff3e6" />
            <stop offset="60%" stopColor="#f7dcc2" />
            <stop offset="100%" stopColor="#e9bb94" />
          </radialGradient>
          <linearGradient id={g('limb')} x1="0" x2="1">
            <stop offset="0%" stopColor="#f3d2b2" />
            <stop offset="50%" stopColor="#fde9d6" />
            <stop offset="100%" stopColor="#e7b993" />
          </linearGradient>
          <linearGradient id={g('hair')} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor="#fffbea" />
            <stop offset="30%" stopColor="#f8e3a6" />
            <stop offset="70%" stopColor="#e6bd62" />
            <stop offset="100%" stopColor="#c99a45" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={g('dress')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff6e0" />
            <stop offset="40%" stopColor="#efd49a" />
            <stop offset="100%" stopColor="#c08a3c" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id={g('petal')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fffdf2" stopOpacity="0.95" />
            <stop offset="60%" stopColor="#f9e2a2" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#fff6d8" stopOpacity="0.4" />
          </linearGradient>
          <radialGradient id={g('wing')} cx="85%" cy="50%" r="95%">
            <stop offset="0%" stopColor="#fffbe8" stopOpacity="0.75" />
            <stop offset="45%" stopColor="#ffe7a6" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#f5c860" stopOpacity="0.12" />
          </radialGradient>
          <radialGradient id={g('iris')} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#c9f0ff" />
            <stop offset="35%" stopColor="#4aa8f0" />
            <stop offset="80%" stopColor="#1b4f9c" />
            <stop offset="100%" stopColor="#0a1f45" />
          </radialGradient>
          <filter id={g('soft')} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          <filter id={g('shine')} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="1.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Luce attorno */}
        <circle className="fairy-aura" cx="100" cy="112" r="96" fill={url('aura')} />

        <g className="fairy-float">
          <g className="fairy-joint" style={{ transform: `translate(${j.x}px, ${j.y}px) rotate(${j.root}deg)`, transformOrigin: '100px 130px' }}>
            {/* Ali: lunghe e sottili, come vetro, con le nervature d'oro */}
            <g className="fairy-joint" style={{ transform: `scale(${j.wings}, ${0.85 + j.wings * 0.15})`, transformOrigin: '100px 86px' }}>
              {[false, true].map((mirror) => (
                <g key={String(mirror)} transform={mirror ? 'matrix(-1 0 0 1 200 0)' : undefined}>
                  <g className={`fairy-wing ${mirror ? 'is-right' : 'is-left'}`}>
                    <path d="M99 82 C 86 60, 62 24, 42 16 C 30 13, 30 30, 46 50 C 60 67, 80 80, 98 88 Z" fill={url('wing')} stroke="#fff1c2" strokeOpacity="0.8" strokeWidth="0.6" />
                    <path d="M98 85 C 82 66, 62 40, 44 22 M97 86 C 80 76, 60 58, 42 38 M96 87 C 82 82, 66 70, 52 58" fill="none" stroke="#fff3c4" strokeOpacity="0.5" strokeWidth="0.4" />
                    <path d="M99 90 C 86 100, 66 122, 60 146 C 57 158, 67 158, 74 146 C 84 128, 94 106, 99 94 Z" fill={url('wing')} stroke="#fff1c2" strokeOpacity="0.75" strokeWidth="0.55" />
                    <path d="M98 93 C 86 110, 72 132, 64 150" fill="none" stroke="#fff3c4" strokeOpacity="0.45" strokeWidth="0.4" />
                    <circle cx="40" cy="20" r="1" fill="#fffbe6" opacity="0.9" />
                  </g>
                </g>
              ))}
            </g>

            {/* Capelli lunghi e sottili, dietro */}
            <g className="fairy-joint" style={rot(j.head * 0.5, 100, 66)}>
              <path d="M90 38 C 92 31, 108 31, 110 38 C 115 56, 114 92, 117 132 C 108 138, 92 138, 83 132 C 86 92, 85 56, 90 38 Z" fill={url('hair')} opacity="0.55" />
              <g className="fairy-hair-strands" fill="none" stroke={url('hair')} strokeLinecap="round">
                {STRANDS.map((d, i) => (
                  <path key={i} d={d} strokeWidth={i % 3 ? 0.7 : 1.1} opacity={0.75 + (i % 3) * 0.08} />
                ))}
              </g>
            </g>

            {/* La veste: seta chiara, lunga fino ai piedi, con ricami d'oro */}
            <g className="fairy-gown" style={{ opacity: j.seated ? 0 : 1 }}>
              <path d="M93 104 C 86 140, 72 180, 58 224 Q 100 236 144 224 C 128 180, 114 140, 107 104 Z" fill={url('petal')} opacity="0.55" />
              <path d="M94 104 C 91 132, 84 172, 70 220 C 86 228, 116 228, 131 220 C 117 172, 109 132, 106 104 Z" fill={url('dress')} />
              <path d="M97 110 C 95 140, 90 180, 82 222 M100.5 110 C 100 150, 99 190, 98 226 M103 110 C 106 140, 112 180, 119 222 M95 120 C 91 150, 84 185, 74 220 M105 120 C 110 150, 117 185, 126 220" fill="none" stroke="#a06d2c" strokeOpacity="0.38" strokeWidth="0.9" />
              <path d="M98.5 112 C 97.5 150, 95 190, 91 224 M102 112 C 103 150, 105.5 190, 108 224" fill="none" stroke="#fff7e2" strokeOpacity="0.45" strokeWidth="0.7" />
              <path d="M70 220 C 86 228, 116 228, 131 220" fill="none" stroke="#f3d27a" strokeWidth="1.2" opacity="0.9" />
              <path d="M74 214 c 3 -3 6 0 9 -2 c 3 -3 6 0 9 -2 c 3 -2 6 1 9 -1 c 3 -2 6 1 9 -1 c 3 -2 6 1 9 0 c 3 -1 5 1 7 1" fill="none" stroke="#f6dc94" strokeWidth="0.5" opacity="0.8" />
            </g>
            <g className="fairy-gown" style={{ opacity: j.seated ? 1 : 0 }}>
              <path d="M93 104 C 86 116, 66 124, 52 138 C 66 154, 134 154, 148 138 C 134 124, 114 116, 107 104 Z" fill={url('petal')} opacity="0.6" />
              <path d="M94 104 C 90 116, 74 124, 62 136 C 76 148, 124 148, 138 136 C 126 124, 110 116, 106 104 Z" fill={url('dress')} />
              <path d="M62 136 C 76 148, 124 148, 138 136" fill="none" stroke="#f3d27a" strokeWidth="1.1" opacity="0.9" />
              <path d="M80 138 C 88 134, 112 134, 120 138" fill="none" stroke="#e8c374" strokeOpacity="0.5" strokeWidth="0.5" />
            </g>

            {/* Busto */}
            <g className="fairy-breath">
              <path d="M97.6 54 L 97.3 70 C 98.5 72.5, 101.5 72.5, 102.7 70 L 102.4 54 Z" fill={url('skin')} />
              <path d="M89.5 72 C 93 69, 107 69, 110.5 72 C 109.5 86, 106.5 96, 106 105 L 94 105 C 93.5 96, 90.5 86, 89.5 72 Z" fill={url('dress')} />
              <path d="M91 72 C 95 79, 98.5 81, 100 84 C 101.5 81, 105 79, 109 72" fill={url('skin')} />
              <path d="M91 72.5 C 95 79.5, 98.5 81.5, 100 84.5 C 101.5 81.5, 105 79.5, 109 72.5" fill="none" stroke="#f3d27a" strokeWidth="0.8" />
              <path d="M100 86 C 98 90, 96 92, 95 97 M100 86 C 102 90, 104 92, 105 97 M100 90 L 100 102" fill="none" stroke="#a8742c" strokeWidth="0.45" opacity="0.6" />
              <path d="M96.6 92 q -1.6 -0.6 -1.8 -2 M103.4 92 q 1.6 -0.6 1.8 -2 M98 97 q -1.4 -0.4 -1.6 -1.6 M102 97 q 1.4 -0.4 1.6 -1.6" fill="none" stroke="#f6dc94" strokeWidth="0.4" />
              {/* Cintura sottile con un nastro che scende davanti */}
              <path d="M93.6 104 C 97 106, 103 106, 106.4 104" fill="none" stroke="#f3d27a" strokeWidth="1.1" />
              <path d="M100 105.5 C 99.4 125, 100.8 145, 99.6 168" fill="none" stroke="#f3d27a" strokeWidth="0.7" opacity={j.seated ? 0 : 0.9} style={{ transition: 'opacity 0.8s' }} />
              <circle cx="100" cy="105.5" r="1.3" fill="#9fd8ff" stroke="#f3d27a" strokeWidth="0.4" filter={url('shine')} />
            </g>

            {/* Braccia con le maniche lunghe da elfa */}
            <Arm shoulder={[90, 72]} upper={j.lU} fore={j.lF} sleeve={url('dress')} skin={url('limb')} />
            <Arm shoulder={[110, 72]} upper={j.rU} fore={j.rF} sleeve={url('dress')} skin={url('limb')} waving={pose === 'wave'} mirror />

            {/* Testa */}
            <g className="fairy-joint" style={rot(j.head, 100, 66)}>
              {/* Orecchie lunghe e appuntite */}
              <path d="M91.4 45.6 C 88 43.8, 84.6 39, 83.2 35.2 C 86.4 37.6, 89.6 41.2, 91.6 43.2 Z" fill={url('skin')} stroke="rgba(176,108,70,0.35)" strokeWidth="0.3" />
              <path d="M108.6 45.6 C 112 43.8, 115.4 39, 116.8 35.2 C 113.6 37.6, 110.4 41.2, 108.4 43.2 Z" fill={url('skin')} stroke="rgba(176,108,70,0.35)" strokeWidth="0.3" />
              <path d="M91 43.5 C 91 35, 109 35, 109 43.5 C 109 50, 105.8 55.2, 100 58.2 C 94.2 55.2, 91 50, 91 43.5 Z" fill={url('skin')} />
              <Face eyes={j.eyes} mouth={talking ? 'o' : j.mouth} talking={talking} iris={url('iris')} />
              {/* Capelli davanti: riga in mezzo, due ciocche dietro le orecchie e due lunghe sul petto */}
              <path d="M100 34.6 C 95 34.2, 91 37, 90.4 43 C 92 39.6, 95.6 37.2, 100 36.6 C 104.4 37.2, 108 39.6, 109.6 43 C 109 37, 105 34.2, 100 34.6 Z" fill={url('hair')} />
              <path d="M90.6 41 C 88.6 52, 89.6 66, 86.6 86 C 86 92, 87.6 98, 88.8 96 C 90 80, 91.6 60, 91.8 46 Z" fill={url('hair')} opacity="0.9" />
              <path d="M109.4 41 C 111.4 52, 110.4 66, 113.4 86 C 114 92, 112.4 98, 111.2 96 C 110 80, 108.4 60, 108.2 46 Z" fill={url('hair')} opacity="0.9" />
              <path d="M90.2 44 C 89.4 58, 90 74, 87.6 92 M109.8 44 C 110.6 58, 110 74, 112.4 92" fill="none" stroke="#fff6dc" strokeWidth="0.35" opacity="0.7" />
              {/* Diadema: un filo d'oro sulla fronte con una goccia blu */}
              <g filter={url('shine')}>
                <path d="M91.2 40.6 Q 100 36.6 108.8 40.6" fill="none" stroke="#f6d684" strokeWidth="0.6" />
                <path d="M100 37.2 C 101.2 38.6, 101.2 40.2, 100 41 C 98.8 40.2, 98.8 38.6, 100 37.2 Z" fill="#7cc8ff" stroke="#f6d684" strokeWidth="0.35" />
                <path d="M96 38.8 q 1.2 -1.4 2.4 -0.6 M104 38.8 q -1.2 -1.4 -2.4 -0.6" fill="none" stroke="#f6d684" strokeWidth="0.4" />
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}

const LIMB_LINE = 'rgba(176, 108, 70, 0.45)';

/** Un segmento affusolato da (x, y) in giù, largo w1 in alto e w2 in basso. */
const seg = (x: number, y: number, len: number, w1: number, w2: number) =>
  `M${x - w1 / 2} ${y} C ${x - w1 / 2} ${y - w1 / 1.6}, ${x + w1 / 2} ${y - w1 / 1.6}, ${x + w1 / 2} ${y} L ${x + w2 / 2} ${y + len} C ${x + w2 / 2} ${y + len + w2 / 1.6}, ${x - w2 / 2} ${y + len + w2 / 1.6}, ${x - w2 / 2} ${y + len} Z`;

const UPPER = 26;
const FORE = 23;

function Arm({ shoulder, upper, fore, sleeve, skin, waving = false, mirror = false }: {
  shoulder: [number, number];
  upper: number;
  fore: number;
  sleeve: string;
  skin: string;
  waving?: boolean;
  mirror?: boolean;
}) {
  const [x, y] = shoulder;
  const e = y + UPPER;
  const w = e + FORE;
  const s = mirror ? -1 : 1;
  return (
    <g className="fairy-joint" style={rot(upper, x, y)}>
      <path d={seg(x, y, UPPER, 4.6, 3.6)} fill={sleeve} stroke="#e8c374" strokeWidth="0.3" />
      <g className="fairy-joint" style={rot(fore, x, e)}>
        <g className={waving ? 'fairy-waving' : undefined} style={{ transformOrigin: `${x}px ${e}px` }}>
          <path d={seg(x, e, FORE - 2, 3.2, 2.4)} fill={skin} stroke={LIMB_LINE} strokeWidth="0.3" />
          {/* Manica lunga a campana: copre l'avambraccio, si allarga verso il polso e scende morbida */}
          <path
            d={`M${x - 2.2} ${e - 1} L ${x + 2.2} ${e - 1} C ${x + 3.4} ${e + 9}, ${x + 6.5 * s} ${e + 16}, ${x + 9 * s} ${w + 9} C ${x + 3 * s} ${w + 12}, ${x - 3 * s} ${w + 7}, ${x - 5.5 * s} ${w} C ${x - 3.8} ${e + 13}, ${x - 2.8} ${e + 6}, ${x - 2.2} ${e - 1} Z`}
            fill={sleeve}
            opacity="0.94"
            stroke="#a8742c"
            strokeOpacity="0.5"
            strokeWidth="0.4"
          />
          <path d={`M${x - 5.5 * s} ${w} C ${x - 3 * s} ${w + 7}, ${x + 3 * s} ${w + 12}, ${x + 9 * s} ${w + 9}`} fill="none" stroke="#f6dc94" strokeWidth="0.6" />
          <path d={`M${x - 1.4} ${w - 1} C ${x - 2.2} ${w + 2}, ${x - 1.2} ${w + 5.6}, ${x} ${w + 6} C ${x + 1.2} ${w + 5.6}, ${x + 2.2} ${w + 2}, ${x + 1.4} ${w - 1} Z`} fill={skin} stroke={LIMB_LINE} strokeWidth="0.3" />
          <path d={`M${x - 1.8} ${w - 1.6} Q ${x} ${w - 0.6} ${x + 1.8} ${w - 1.6}`} fill="none" stroke="#f3d27a" strokeWidth="0.5" />
        </g>
      </g>
    </g>
  );
}

function Face({ eyes, mouth, talking, iris }: { eyes: Joints['eyes']; mouth: Joints['mouth']; talking: boolean; iris: string }) {
  const ink = '#3b2414';
  const up = eyes === 'up' ? -0.5 : 0;
  return (
    <g className="fairy-face">
      {/* Guance appena rosate */}
      <ellipse cx="94.6" cy="50.4" rx="2" ry="1.2" fill="#f0a08a" opacity="0.18" />
      <ellipse cx="105.4" cy="50.4" rx="2" ry="1.2" fill="#f0a08a" opacity="0.18" />
      {/* Sopracciglia sottili e arcuate */}
      <path d={eyes === 'soft' ? 'M92.8 42.8 Q 95.4 41.6 98.2 42.6' : 'M92.6 42.6 Q 95.4 40.8 98.4 42'} fill="none" stroke="#b98f4e" strokeWidth="0.45" strokeLinecap="round" />
      <path d={eyes === 'soft' ? 'M107.2 42.8 Q 104.6 41.6 101.8 42.6' : 'M107.4 42.6 Q 104.6 40.8 101.6 42'} fill="none" stroke="#b98f4e" strokeWidth="0.45" strokeLinecap="round" />
      {eyes === 'closed' ? (
        <>
          <path d="M93.2 46.2 Q 95.8 47.8 98.6 46.2" fill="none" stroke={ink} strokeWidth="0.55" strokeLinecap="round" />
          <path d="M101.4 46.2 Q 104.2 47.8 106.8 46.2" fill="none" stroke={ink} strokeWidth="0.55" strokeLinecap="round" />
          <path d="M94 47 l -0.4 0.9 M95.6 47.4 l -0.2 1 M104.4 47.4 l 0.2 1 M106 47 l 0.4 0.9" stroke={ink} strokeWidth="0.3" />
        </>
      ) : (
        <g className="fairy-eyes">
          {[
            { d: 'M93.2 46.2 Q 95.8 44.1 98.6 45.8 Q 95.9 47.7 93.2 46.2 Z', cx: 95.9, lid: 'M92.8 46.3 Q 95.6 43.7 98.8 45.7', wing: 'M93.2 46.1 l -1 -0.9' },
            { d: 'M101.4 45.8 Q 104.2 44.1 106.8 46.2 Q 104.1 47.7 101.4 45.8 Z', cx: 104.1, lid: 'M101.2 45.7 Q 104.4 43.7 107.2 46.3', wing: 'M106.8 46.1 l 1 -0.9' },
          ].map((e) => (
            <g key={e.cx}>
              <path d={e.d} fill="#fbf7f2" />
              <circle cx={e.cx} cy={45.95 + up} r={eyes === 'soft' ? 1.05 : 1.2} fill={iris} />
              <circle cx={e.cx} cy={45.95 + up} r="0.45" fill="#06122b" />
              <circle cx={e.cx + 0.4} cy={45.5 + up} r="0.32" fill="#fff" />
              <path d={e.lid} fill="none" stroke={ink} strokeWidth="0.6" strokeLinecap="round" />
              <path d={e.wing} stroke={ink} strokeWidth="0.45" strokeLinecap="round" />
            </g>
          ))}
        </g>
      )}
      {/* Naso */}
      <path d="M100.2 47.4 Q 100.9 50.6 99.6 51.2" fill="none" stroke="#c8906c" strokeWidth="0.35" strokeLinecap="round" opacity="0.7" />
      {/* Labbra */}
      {mouth === 'o' && talking ? (
        <ellipse className="fairy-mouth-talk" cx="100" cy="53.6" rx="1.1" ry="0.9" fill="#a85a4c" />
      ) : mouth === 'big' ? (
        <path d="M97.8 53 Q 100 55.6 102.2 53 Q 100 53.8 97.8 53 Z" fill="#b9675a" />
      ) : mouth === 'sad' ? (
        <path d="M98.2 54 Q 100 53.2 101.8 54" fill="none" stroke="#a85a4c" strokeWidth="0.55" strokeLinecap="round" />
      ) : mouth === 'small' ? (
        <path d="M98.8 53.4 Q 100 53.9 101.2 53.4" fill="none" stroke="#a85a4c" strokeWidth="0.55" strokeLinecap="round" />
      ) : (
        <>
          <path d="M98 53.1 Q 99 52.5 100 52.9 Q 101 52.5 102 53.1 Q 100 54.7 98 53.1 Z" fill="#c47a6a" />
          <path d="M98 53.1 Q 100 54.1 102 53.1" fill="none" stroke="#9a4f42" strokeWidth="0.25" />
        </>
      )}
    </g>
  );
}

/** Polvere dorata che sale piano attorno alla fata (canvas, si ferma se la scheda non è visibile). */
function FairyDust({ intensity }: { intensity: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const level = useRef(intensity);
  level.current = intensity;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number };
    const parts: P[] = [];
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = canvas.width;
      const h = canvas.height;
      acc += dt * 22 * level.current;
      while (acc > 1) {
        acc -= 1;
        const a = Math.random() * Math.PI * 2;
        const d = (0.12 + Math.random() * 0.22) * Math.min(w, h);
        parts.push({
          x: w / 2 + Math.cos(a) * d,
          y: h * 0.48 + Math.sin(a) * d * 1.1,
          vx: (Math.random() - 0.5) * 12 * dpr,
          vy: (-10 - Math.random() * 22) * dpr,
          life: 0,
          max: 1.6 + Math.random() * 2.2,
          r: (0.6 + Math.random() * 1.6) * dpr,
        });
      }
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        if (p.life > p.max) {
          parts.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt + Math.sin((p.life + i) * 3) * 0.15 * dpr;
        p.y += p.vy * dt;
        const t = p.life / p.max;
        const alpha = Math.sin(Math.PI * t) * 0.9;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
        grad.addColorStop(0, `rgba(255, 246, 210, ${alpha})`);
        grad.addColorStop(0.4, `rgba(247, 205, 110, ${alpha * 0.5})`);
        grad.addColorStop(1, 'rgba(240, 180, 64, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return <canvas ref={ref} className="fairy-dust" aria-hidden="true" />;
}
