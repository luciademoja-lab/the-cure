import { SacredSymbol, symbolForLevel } from '../atoms/SacredSymbol';

/**
 * Il Percorso come mappa: un filo d'oro che sale di tappa in tappa.
 * Le tappe raggiunte sono illuminate; le altre restano un punto appena visibile, senza nome.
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
          <radialGradient id="pm-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f7c77a" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f7c77a" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Solo il sentiero: un filo appena visibile, acceso d'oro fin dove sei arrivata. */}
        <path d={pathD} fill="none" stroke="rgba(196, 137, 58, 0.28)" strokeWidth="2" strokeLinecap="round" strokeDasharray="1 14" />
        <path d={litD} fill="none" stroke="#d9a04f" strokeWidth="2.5" strokeLinecap="round" className="path-map-lit" />

        {levels.map((l, i) => {
          const [x, y] = pts[i] ?? pts[pts.length - 1];
          return (
            <g key={l.level}>
              {l.unlocked && <circle cx={x} cy={y - 6} r="70" fill="url(#pm-glow)" className={l.level === lastLit ? 'path-map-here' : ''} />}
              {/* Le tappe ancora nascoste sono solo un punto: si vedono ma non si leggono. */}
              {!l.unlocked && <circle cx={x} cy={y} r="4" fill="rgba(122, 113, 104, 0.25)" />}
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
