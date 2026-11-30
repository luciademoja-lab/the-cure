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
  lT: number; // gamba sinistra: anca
  lS: number; // ginocchio
  rT: number;
  rS: number;
  wings: number; // 1 = aperte, meno = chiuse
  glow: number;
  eyes: 'open' | 'closed' | 'up' | 'soft';
  mouth: 'smile' | 'big' | 'sad' | 'small' | 'o';
};

const BASE: Joints = {
  root: 0, x: 0, y: 0, head: 0,
  lU: 14, lF: -18, rU: -14, rF: 18,
  lT: 4, lS: -2, rT: -4, rS: 2,
  wings: 1, glow: 0.8, eyes: 'open', mouth: 'smile',
};

export const POSES: Record<FairyPose, Joints> = {
  serene: BASE,
  sleep: {
    ...BASE, root: -80, x: 4, y: 34, head: -14,
    lU: -30, lF: -128, rU: 22, rF: 128,
    lT: 28, lS: -58, rT: 18, rS: -42,
    wings: 0.5, glow: 0.34, eyes: 'closed', mouth: 'small',
  },
  stretch: {
    ...BASE, y: -8, head: -5,
    lU: 165, lF: 4, rU: -165, rF: -4,
    lT: 6, lS: 4, rT: -6, rS: -4,
    wings: 1.25, glow: 1.5, eyes: 'open', mouth: 'o',
  },
  happy: {
    ...BASE, y: -4, head: -7,
    lU: 118, lF: 26, rU: -118, rF: -26,
    lT: 12, lS: 26, rT: -6, rS: 10,
    wings: 1.15, glow: 1.15, mouth: 'big',
  },
  sad: {
    ...BASE, y: 8, head: 11,
    lU: 3, lF: -34, rU: -3, rF: 34,
    lT: 2, lS: 0, rT: -2, rS: 0,
    wings: 0.72, glow: 0.45, eyes: 'soft', mouth: 'sad',
  },
  compassion: {
    ...BASE, y: 2, head: -10,
    lU: 20, lF: -145, rU: -20, rF: 145,
    lT: 5, lS: -4, rT: -5, rS: 4,
    wings: 0.95, glow: 1, eyes: 'soft', mouth: 'smile',
  },
  curious: {
    ...BASE, root: 4, head: 15,
    lU: 38, lF: -100, rU: -20, rF: 171,
    lT: 8, lS: 14, rT: -4, rS: 0,
    wings: 1.05, glow: 0.9, eyes: 'open', mouth: 'small',
  },
  energetic: {
    ...BASE, root: -6, y: -10, head: -6,
    lU: 152, lF: -12, rU: -152, rF: 12,
    lT: 32, lS: -14, rT: -36, rS: 44,
    wings: 1.25, glow: 1.3, mouth: 'big',
  },
  think: {
    ...BASE, head: 9,
    lU: -24, lF: -96, rU: -20, rF: 171,
    wings: 0.95, glow: 0.85, eyes: 'up', mouth: 'small',
  },
  yogi: {
    ...BASE, y: 12, head: 0,
    lU: 30, lF: -62, rU: -30, rF: 62,
    lT: 78, lS: -140, rT: -78, rS: 140,
    wings: 0.9, glow: 0.75, eyes: 'closed', mouth: 'smile',
  },
  listen: {
    ...BASE, head: 10,
    lU: 10, lF: -40, rU: -10, rF: 40,
    wings: 1, glow: 0.85, eyes: 'open', mouth: 'smile',
  },
  wave: {
    ...BASE, head: -8,
    lU: 10, lF: -24, rU: -158, rF: -22,
    wings: 1.1, glow: 1, eyes: 'open', mouth: 'big',
  },
};

/** Rotazione attorno a un'articolazione (coordinate del disegno). */
const rot = (deg: number, ox: number, oy: number): CSSProperties => ({
  transform: `rotate(${deg}deg)`,
  transformOrigin: `${ox}px ${oy}px`,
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
            <stop offset="0%" stopColor="#fff3cf" />
            <stop offset="25%" stopColor="#f6d27c" />
            <stop offset="65%" stopColor="#dca447" />
            <stop offset="100%" stopColor="#b9792a" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id={g('dress')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fffef6" />
            <stop offset="45%" stopColor="#fdf0c8" />
            <stop offset="100%" stopColor="#f2cd72" stopOpacity="0.95" />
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
        <circle className="fairy-aura" cx="100" cy="112" r="92" fill={url('aura')} />

        <g className="fairy-float">
          <g className="fairy-joint" style={{ transform: `translate(${j.x}px, ${j.y}px) rotate(${j.root}deg)`, transformOrigin: '100px 130px' }}>
            {/* Ali: quattro, sottili come vetro, con le nervature d'oro */}
            <g className="fairy-joint" style={{ transform: `scale(${j.wings}, ${0.85 + j.wings * 0.15})`, transformOrigin: '100px 100px' }}>
              {[false, true].map((mirror) => (
                <g key={String(mirror)} transform={mirror ? 'matrix(-1 0 0 1 200 0)' : undefined}>
                  <g className={`fairy-wing ${mirror ? 'is-right' : 'is-left'}`}>
                    <path
                      d="M99 97 C 86 72, 56 40, 36 50 C 20 58, 30 86, 58 98 C 74 105, 88 104, 98 103 Z"
                      fill={url('wing')}
                      stroke="#fff1c2"
                      strokeOpacity="0.85"
                      strokeWidth="0.8"
                    />
                    <path d="M98 100 C 80 88, 60 70, 42 56 M96 101 C 78 96, 58 90, 40 74 M95 102 C 80 102, 66 100, 52 94" fill="none" stroke="#fff3c4" strokeOpacity="0.55" strokeWidth="0.5" />
                    <path
                      d="M99 104 C 84 110, 58 122, 54 142 C 51 158, 70 160, 82 140 C 89 128, 95 116, 99 108 Z"
                      fill={url('wing')}
                      stroke="#fff1c2"
                      strokeOpacity="0.8"
                      strokeWidth="0.7"
                    />
                    <path d="M98 107 C 86 120, 70 134, 60 148 M97 109 C 90 124, 82 136, 76 146" fill="none" stroke="#fff3c4" strokeOpacity="0.5" strokeWidth="0.45" />
                    <circle cx="48" cy="62" r="1.2" fill="#fffbe6" opacity="0.9" />
                    <circle cx="62" cy="140" r="0.9" fill="#fffbe6" opacity="0.8" />
                  </g>
                </g>
              ))}
            </g>

            {/* Capelli lunghi, dietro */}
            <g className="fairy-joint" style={rot(j.head * 0.6, 100, 82)}>
              <path
                className="fairy-hair-back"
                d="M86 50 C 89 37, 111 37, 114 50 C 121 62, 120 84, 123 104 C 126 124, 121 142, 127 160 C 117 154, 113 136, 110 120 C 108 108, 105 99, 100 97 C 95 99, 92 108, 90 120 C 87 136, 83 154, 73 160 C 79 142, 74 124, 77 104 C 80 84, 79 62, 86 50 Z"
                fill={url('hair')}
              />
              <path d="M114 70 C 118 96, 118 124, 124 152 M86 70 C 82 96, 82 124, 76 152 M110 80 C 112 104, 112 124, 115 142 M90 80 C 88 104, 88 124, 85 142" fill="none" stroke="#fff4d0" strokeOpacity="0.45" strokeWidth="0.6" />
            </g>

            {/* Gambe (sotto la gonna) */}
            <Leg hip={[96, 138]} thigh={j.lT} shin={j.lS} fill={url('limb')} />
            <Leg hip={[104, 138]} thigh={j.rT} shin={j.rS} fill={url('limb')} />

            {/* Gonna di petali di luce */}
            <g className="fairy-skirt">
              {[-54, -36, -18, 0, 18, 36, 54].map((a) => (
                <path
                  key={`b${a}`}
                  d="M100 114 C 90 126, 88 144, 100 162 C 112 144, 110 126, 100 114 Z"
                  fill={url('petal')}
                  opacity="0.7"
                  transform={`rotate(${a} 100 114)`}
                />
              ))}
              {[-40, -20, 0, 20, 40].map((a) => (
                <path
                  key={`f${a}`}
                  d="M100 114 C 92 124, 91 138, 100 152 C 109 138, 108 124, 100 114 Z"
                  fill={url('dress')}
                  stroke="#fff6d2"
                  strokeOpacity="0.7"
                  strokeWidth="0.5"
                  transform={`rotate(${a} 100 114)`}
                />
              ))}
            </g>

            {/* Busto */}
            <g className="fairy-breath">
              <ellipse cx="100" cy="90" rx="11.5" ry="4" fill={url('skin')} />
              <path d="M89 90 C 92 85, 108 85, 111 90 C 110 100, 106 108, 105 118 L 95 118 C 94 108, 90 100, 89 90 Z" fill={url('dress')} />
              <path d="M92 90 C 96 96, 104 96, 108 90" fill="none" stroke="#fff8dc" strokeWidth="0.8" opacity="0.9" />
              <path d="M95 117 C 98 112, 102 112, 105 117" fill="none" stroke="#fff8dc" strokeWidth="0.6" opacity="0.8" />
              <circle cx="100" cy="98" r="1.7" fill="#fffbe8" filter={url('shine')} />
            </g>

            {/* Collo */}
            <path d="M97 76 L 97 87 L 103 87 L 103 76 Z" fill={url('skin')} />

            {/* Braccia */}
            <Arm shoulder={[90, 90]} upper={j.lU} fore={j.lF} fill={url('limb')} />
            <Arm shoulder={[110, 90]} upper={j.rU} fore={j.rF} fill={url('limb')} waving={pose === 'wave'} />

            {/* Testa */}
            <g className="fairy-joint" style={rot(j.head, 100, 82)}>
              <path d="M88 62 C 84 60, 80 55, 78 50 C 83 53, 86 56, 89 58 Z" fill={url('skin')} />
              <path d="M112 62 C 116 60, 120 55, 122 50 C 117 53, 114 56, 111 58 Z" fill={url('skin')} />
              <ellipse cx="100" cy="64" rx="12.5" ry="14" fill={url('skin')} />
              <Face eyes={j.eyes} mouth={talking ? 'o' : j.mouth} talking={talking} />
              {/* Ciuffo a ciocche e ciocche lunghe davanti alle spalle */}
              <path d="M86.5 58 C 86 44, 98 38, 108 42 C 115 45, 117 52, 115 60 C 113 55, 110 52, 106 51 C 107 55, 106 58, 104 61 C 103 56, 100 53, 96 52 C 96 56, 94 58, 91 60 C 91 56, 90 54, 88 54 C 87 55, 86.5 56, 86.5 58 Z" fill={url('hair')} />
              <path d="M95 44 C 99 41, 104 41, 108 43 M92 48 C 96 45, 101 44, 106 46" fill="none" stroke="#fffbe8" strokeOpacity="0.7" strokeWidth="0.6" strokeLinecap="round" />
              <path d="M87.5 57 C 84 68, 86 80, 82 94 C 81 99, 84 102, 86 99 C 88 88, 89 72, 89.5 61 Z" fill={url('hair')} />
              <path d="M112.5 57 C 116 68, 114 80, 118 94 C 119 99, 116 102, 114 99 C 112 88, 111 72, 110.5 61 Z" fill={url('hair')} />
              {/* Diadema: una piccola luna crescente con una stella */}
              <g filter={url('shine')}>
                <path d="M89 45 a 5.6 5.6 0 1 0 7.6 5.4 a 4.2 4.2 0 1 1 -7.6 -5.4 Z" fill="#fff3c2" />
                <path d="M100.5 40.5 l 0.9 2 l 2.1 0.3 l -1.6 1.4 l 0.5 2.1 l -1.9 -1.1 l -1.9 1.1 l 0.5 -2.1 l -1.6 -1.4 l 2.1 -0.3 Z" fill="#fffbe6" />
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}

const LIMB_LINE = 'rgba(176, 108, 70, 0.55)';

/** Un segmento affusolato da (x, y) in giù, largo w1 in alto e w2 in basso. */
const seg = (x: number, y: number, len: number, w1: number, w2: number) =>
  `M${x - w1 / 2} ${y} C ${x - w1 / 2} ${y - w1 / 1.6}, ${x + w1 / 2} ${y - w1 / 1.6}, ${x + w1 / 2} ${y} L ${x + w2 / 2} ${y + len} C ${x + w2 / 2} ${y + len + w2 / 1.6}, ${x - w2 / 2} ${y + len + w2 / 1.6}, ${x - w2 / 2} ${y + len} Z`;

function Arm({ shoulder, upper, fore, fill, waving = false }: { shoulder: [number, number]; upper: number; fore: number; fill: string; waving?: boolean }) {
  const [x, y] = shoulder;
  return (
    <g className="fairy-joint" style={rot(upper, x, y)}>
      <path d={seg(x, y, 22, 4.8, 3.6)} fill={fill} stroke={LIMB_LINE} strokeWidth="0.35" />
      <path d={`M${x - 3.6} ${y - 0.5} C ${x - 3.4} ${y - 5}, ${x + 3.4} ${y - 5}, ${x + 3.6} ${y - 0.5} C ${x + 2.2} ${y + 4.5}, ${x - 2.2} ${y + 4.5}, ${x - 3.6} ${y - 0.5} Z`} fill="#fdf3d2" stroke="#f0cf7a" strokeWidth="0.4" />
      <g className="fairy-joint" style={rot(fore, x, y + 22)}>
        <g className={waving ? 'fairy-waving' : undefined} style={{ transformOrigin: `${x}px ${y + 22}px` }}>
          <path d={seg(x, y + 22, 20, 3.6, 2.8)} fill={fill} stroke={LIMB_LINE} strokeWidth="0.35" />
          <path d={`M${x - 1.8} ${y + 42} C ${x - 2.6} ${y + 45}, ${x - 1.4} ${y + 48.5}, ${x} ${y + 48.5} C ${x + 1.6} ${y + 48.5}, ${x + 2.6} ${y + 45}, ${x + 1.8} ${y + 42} Z`} fill={fill} stroke={LIMB_LINE} strokeWidth="0.3" />
          <circle cx={x} cy={y + 41.5} r="1.6" fill="none" stroke="#f6d684" strokeWidth="0.5" />
        </g>
      </g>
    </g>
  );
}

function Leg({ hip, thigh, shin, fill }: { hip: [number, number]; thigh: number; shin: number; fill: string }) {
  const [x, y] = hip;
  return (
    <g className="fairy-joint" style={rot(thigh, x, y)}>
      <path d={seg(x, y, 24, 6.2, 4.6)} fill={fill} stroke={LIMB_LINE} strokeWidth="0.35" />
      <g className="fairy-joint" style={rot(shin, x, y + 24)}>
        <path d={seg(x, y + 24, 23, 4.6, 3)} fill={fill} stroke={LIMB_LINE} strokeWidth="0.35" />
        <path d={`M${x - 1.6} ${y + 46} C ${x - 2.6} ${y + 50}, ${x - 1} ${y + 55}, ${x} ${y + 55.5} C ${x + 1} ${y + 55}, ${x + 2.6} ${y + 50}, ${x + 1.6} ${y + 46} Z`} fill="#fbe7b0" stroke="#e8bf62" strokeWidth="0.4" />
      </g>
    </g>
  );
}

function Face({ eyes, mouth, talking }: { eyes: Joints['eyes']; mouth: Joints['mouth']; talking: boolean }) {
  const ink = '#5a3416';
  return (
    <g className="fairy-face">
      {/* Guance */}
      <circle cx="92.5" cy="70" r="2.6" fill="#f4a08a" opacity="0.32" />
      <circle cx="107.5" cy="70" r="2.6" fill="#f4a08a" opacity="0.32" />
      {/* Sopracciglia */}
      <path d={eyes === 'soft' ? 'M91.5 60.5 q 2.8 -1.2 5 0.6' : 'M91.5 60 q 2.8 -1.6 5.2 -0.2'} fill="none" stroke="#c99a52" strokeWidth="0.7" strokeLinecap="round" />
      <path d={eyes === 'soft' ? 'M108.5 60.5 q -2.8 -1.2 -5 0.6' : 'M108.5 60 q -2.8 -1.6 -5.2 -0.2'} fill="none" stroke="#c99a52" strokeWidth="0.7" strokeLinecap="round" />
      {eyes === 'closed' ? (
        <>
          <path d="M91.8 65.6 q 2.5 2.1 5 0" fill="none" stroke={ink} strokeWidth="0.9" strokeLinecap="round" />
          <path d="M103.2 65.6 q 2.5 2.1 5 0" fill="none" stroke={ink} strokeWidth="0.9" strokeLinecap="round" />
        </>
      ) : (
        <g className="fairy-eyes">
          {[94.3, 105.7].map((cx) => (
            <g key={cx}>
              <ellipse cx={cx} cy={eyes === 'up' ? 65 : 66} rx="2" ry={eyes === 'soft' ? 2.1 : 2.6} fill={ink} />
              <circle cx={cx + 0.7} cy={eyes === 'up' ? 64 : 65} r="0.75" fill="#fff" />
              <path d={`M${cx - 2.6} ${eyes === 'up' ? 63.4 : 64.2} q 2.6 -1.8 5.2 0`} fill="none" stroke={ink} strokeWidth="0.6" strokeLinecap="round" />
            </g>
          ))}
        </g>
      )}
      {mouth === 'o' && talking ? (
        <ellipse className="fairy-mouth-talk" cx="100" cy="73.4" rx="1.6" ry="1.4" fill="#b5553f" />
      ) : mouth === 'big' ? (
        <path d="M96.8 72.2 q 3.2 3.6 6.4 0 Z" fill="#c96650" />
      ) : mouth === 'sad' ? (
        <path d="M97.6 74.2 q 2.4 -1.5 4.8 0" fill="none" stroke="#b5553f" strokeWidth="0.8" strokeLinecap="round" />
      ) : mouth === 'small' ? (
        <path d="M98.6 73 q 1.4 0.9 2.8 0" fill="none" stroke="#b5553f" strokeWidth="0.8" strokeLinecap="round" />
      ) : (
        <path d="M97.4 72.4 q 2.6 2.2 5.2 0" fill="none" stroke="#b5553f" strokeWidth="0.85" strokeLinecap="round" />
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
