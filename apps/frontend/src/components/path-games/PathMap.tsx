import { useMemo } from 'react';
import { SacredSymbol, symbolForLevel } from '../atoms/SacredSymbol';

/**
 * Il Percorso come mappa, nello stile della fontana: un sentiero che sale tra isole sospese.
 * Le tappe raggiunte sono illuminate; le altre restano nascoste tra le foglie, senza nome.
 */

export type MapLevel = { level: number; name: string; unlocked: boolean; answered: boolean };

/** Dove sta ogni tappa, in percentuale sulla mappa (dal basso verso l'alto, a zig-zag). */
export const NODE_POS: Array<[number, number]> = [
  [50, 90],
  [26, 77],
  [70, 65],
  [32, 52],
  [68, 39],
  [30, 26],
  [56, 12],
];

const C = {
  stoneTop: '#f8e7c8', stoneLight: '#e9c995', stoneDark: '#c99b5f',
  roseTop: '#f1d2a6', roseLight: '#dba76a', roseDark: '#b47b42',
  tealTop: '#d3e6d0', tealLight: '#a9c9ab', tealDark: '#86aa8b',
  leaf: '#93b88a', leafDark: '#6f9a6c', leafLight: '#b9d3a6',
};

function Island({ x, y, w, lit }: { x: number; y: number; w: number; lit: boolean }) {
  const h = w * 0.5;
  const top = lit ? C.roseTop : C.stoneTop;
  const left = lit ? C.roseLight : C.stoneLight;
  const right = lit ? C.roseDark : C.stoneDark;
  return (
    <g>
      <polygon points={`${x - w},${y} ${x},${y + h} ${x},${y + h + 18} ${x - w},${y + 18}`} fill={left} />
      <polygon points={`${x},${y + h} ${x + w},${y} ${x + w},${y + 18} ${x},${y + h + 18}`} fill={right} />
      <polygon points={`${x - w},${y} ${x},${y - h} ${x + w},${y} ${x},${y + h}`} fill={top} />
    </g>
  );
}

function Leaves({ x, y, seed }: { x: number; y: number; seed: number }) {
  const leaves = useMemo(() => {
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: 16 }, () => ({
      dx: (rnd() - 0.5) * 120,
      dy: (rnd() - 0.55) * 56,
      r: rnd() * 180,
      s: 0.9 + rnd() * 0.7,
      c: [C.leaf, C.leafDark, C.leafLight][Math.floor(rnd() * 3)],
    }));
  }, [seed]);
  return (
    <g className="path-leaves">
      <ellipse cx={x} cy={y + 4} rx={66} ry={34} fill={C.leafDark} opacity="0.9" />
      {leaves.map((l, i) => (
        <ellipse
          key={i}
          cx={x + l.dx}
          cy={y + l.dy}
          rx={22 * l.s}
          ry={9 * l.s}
          fill={l.c}
          transform={`rotate(${l.r} ${x + l.dx} ${y + l.dy})`}
        />
      ))}
    </g>
  );
}

export function PathMap({
  levels,
  selected,
  onSelect,
}: {
  levels: MapLevel[];
  selected: number | null;
  onSelect: (level: number) => void;
}) {
  const W = 800;
  const H = 1000;
  const pts = NODE_POS.map(([px, py]) => [(px / 100) * W, (py / 100) * H] as const);
  const lastLit = Math.max(0, ...levels.filter((l) => l.unlocked).map((l) => l.level));
  // Il sentiero: una curva morbida da tappa a tappa; acceso fino all'ultima tappa raggiunta.
  const pathD = pts.map(([x, y], i) => (i === 0 ? `M${x} ${y}` : `Q${(pts[i - 1][0] + x) / 2 + (i % 2 ? -90 : 90)} ${(pts[i - 1][1] + y) / 2} ${x} ${y}`)).join(' ');
  const litD = pts
    .slice(0, Math.max(1, lastLit))
    .map(([x, y], i) => (i === 0 ? `M${x} ${y}` : `Q${(pts[i - 1][0] + x) / 2 + (i % 2 ? -90 : 90)} ${(pts[i - 1][1] + y) / 2} ${x} ${y}`))
    .join(' ');

  return (
    <div className="path-map">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <linearGradient id="pm-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8a6340" />
            <stop offset="45%" stopColor="#d49a52" />
            <stop offset="100%" stopColor="#f8dfaf" />
          </linearGradient>
          <radialGradient id="pm-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff2c8" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#ffd98a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} rx="28" fill="url(#pm-sky)" />
        <circle cx="640" cy="120" r="46" fill="#fff1d6" opacity="0.8" />
        {[[140, 140, 120], [520, 260, 90], [660, 520, 110]].map(([x, y, w], i) => (
          <g key={i} opacity="0.7">
            <rect x={x - w / 2} y={y} width={w} height="18" rx="9" fill="#f7e2c2" />
            <rect x={x - w / 4} y={y - 11} width={w / 2} height="18" rx="9" fill="#fbefd9" />
          </g>
        ))}

        <path d={pathD} fill="none" stroke="#f2dcb6" strokeWidth="14" strokeLinecap="round" strokeDasharray="2 22" />
        <path d={litD} fill="none" stroke="#ffe3a0" strokeWidth="8" strokeLinecap="round" className="path-map-lit" />

        {levels.map((l, i) => {
          const [x, y] = pts[i] ?? pts[pts.length - 1];
          return (
            <g key={l.level}>
              {l.unlocked && <circle cx={x} cy={y - 6} r="86" fill="url(#pm-glow)" className={l.level === lastLit ? 'path-map-here' : ''} />}
              <Island x={x} y={y} w={62} lit={l.unlocked} />
              {!l.unlocked && <Leaves x={x} y={y - 4} seed={l.level} />}
            </g>
          );
        })}
      </svg>

      {levels.map((l, i) => {
        const [px, py] = NODE_POS[i] ?? NODE_POS[NODE_POS.length - 1];
        return (
          <button
            key={l.level}
            type="button"
            data-path-node={l.level}
            className={`path-map-node ${l.unlocked ? 'is-lit' : 'is-hidden'} ${selected === l.level ? 'is-selected' : ''} ${l.answered ? 'is-answered' : ''}`}
            style={{ left: `${px}%`, top: `${py}%` }}
            onClick={() => l.unlocked && onSelect(l.level)}
            disabled={!l.unlocked}
            aria-label={l.unlocked ? `${l.level}. ${l.name}` : undefined}
            aria-hidden={l.unlocked ? undefined : true}
          >
            {l.unlocked && (
              <>
                <span className="path-map-symbol">
                  <SacredSymbol kind={symbolForLevel(l.level)} size={26} />
                </span>
                <span className="path-map-name">{l.name}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
