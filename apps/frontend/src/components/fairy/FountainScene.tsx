import { useMemo } from 'react';

/**
 * Lo sfondo dopo l'accesso: un giardino sospeso fatto di forme geometriche (prospettiva isometrica,
 * tinte pastello piatte), con una luce soffusa che potrebbe essere alba o tramonto.
 * Al centro una fontana a vasche sovrapposte; la lucciola dorme sulla vasca più alta.
 */

/** Dove sta la fontana sullo schermo: serve alla lucciola per posarsi sulla vasca più alta. */
export function fountainLayout(vw: number, vh: number) {
  const height = Math.min(vh * 0.74, vw * 1.25, 860);
  const width = height * 0.8;
  const left = vw / 2 - width / 2;
  const top = vh - height;
  // La vasca più alta, nel disegno (800 × 1000), è a (400, 372).
  return { width, height, left, top, bowlX: left + width / 2, bowlY: top + height * 0.372 };
}

type Pt = [number, number];
const pts = (p: Pt[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** Un prisma a n lati visto in isometria: faccia superiore centrata in (cx, cy), facce laterali in tinte piatte. */
function Prism({ cx, cy, r, h, n = 8, top, light, dark, rot = 22.5 }: {
  cx: number; cy: number; r: number; h: number; n?: number; top: string; light: string; dark: string; rot?: number;
}) {
  const v: Pt[] = Array.from({ length: n }, (_, i) => {
    const a = ((i * 360) / n + rot) * (Math.PI / 180);
    return [cx + r * Math.cos(a), cy + r * 0.5 * Math.sin(a)];
  });
  const faces = h > 0
    ? v.map((p, i) => {
        const q = v[(i + 1) % n];
        const mid = (((i + 0.5) * 360) / n + rot) * (Math.PI / 180);
        if (Math.sin(mid) <= 0.01) return null; // faccia sul retro
        const fill = Math.cos(mid) < 0 ? light : dark;
        return <polygon key={i} points={pts([p, q, [q[0], q[1] + h], [p[0], p[1] + h]])} fill={fill} />;
      })
    : null;
  return (
    <g>
      {faces}
      <polygon points={pts(v)} fill={top} />
    </g>
  );
}

/** Un blocco squadrato in isometria: spigolo davanti in basso in (x, y), lati a e b, altezza h. */
function Block({ x, y, a, b, h, top, left, right }: { x: number; y: number; a: number; b: number; h: number; top: string; left: string; right: string }) {
  const c = 0.866;
  const pA: Pt = [x, y];
  const pL: Pt = [x - a * c, y - a * 0.5];
  const pR: Pt = [x + b * c, y - b * 0.5];
  const pT: Pt = [x - a * c + b * c, y - a * 0.5 - b * 0.5];
  const up = (p: Pt): Pt => [p[0], p[1] - h];
  return (
    <g>
      <polygon points={pts([pL, pA, up(pA), up(pL)])} fill={left} />
      <polygon points={pts([pA, pR, up(pR), up(pA)])} fill={right} />
      <polygon points={pts([up(pL), up(pA), up(pR), up(pT)])} fill={top} />
    </g>
  );
}

/** Poche stelle tenui, sempre uguali (niente Math.random in render). */
function seeded(n: number) {
  let s = 4242;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, () => ({ x: rnd() * 1600, y: rnd() * 260, r: 0.5 + rnd() * 1.1, d: rnd() * 6 }));
}

// Tavolozza tra alba e tramonto: nessun colore scuro.
const C = {
  stoneTop: '#f8e7c8', stoneLight: '#e9c995', stoneDark: '#c99b5f',
  roseTop: '#f1d2a6', roseLight: '#dba76a', roseDark: '#b47b42',
  sandTop: '#fbeed6', sandLight: '#efd3a2', sandDark: '#d1a66a',
  tealTop: '#d3e6d0', tealLight: '#a9c9ab', tealDark: '#86aa8b',
  water: '#bfe0d6', waterDeep: '#9ccabc', gold: '#f6c25a',
};

export function FountainScene({ vw, vh }: { vw: number; vh: number }) {
  const stars = useMemo(() => seeded(40), []);
  const f = fountainLayout(vw, vh);

  return (
    <div className="fountain-scene" aria-hidden="true">
      <svg className="fountain-sky" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="fs-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8a6340" />
            <stop offset="35%" stopColor="#b9824a" />
            <stop offset="64%" stopColor="#dca25a" />
            <stop offset="86%" stopColor="#f2c27c" />
            <stop offset="100%" stopColor="#fbe3b6" />
          </linearGradient>
          <radialGradient id="fs-sun" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff4dc" stopOpacity="0.95" />
            <stop offset="30%" stopColor="#ffdca0" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#f2b46a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="fs-haze" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbe3b6" stopOpacity="0" />
            <stop offset="100%" stopColor="#fbe3b6" stopOpacity="0.5" />
          </linearGradient>
        </defs>
        <rect width="1600" height="1000" fill="url(#fs-sky)" />
        {stars.map((st, i) => (
          <circle key={i} className={i % 3 === 0 ? 'fs-star twinkle' : 'fs-star'} cx={st.x} cy={st.y} r={st.r} fill="#fff6ea" opacity="0.5" style={{ animationDelay: `${st.d}s` }} />
        ))}
        {/* Il sole basso sull'orizzonte: non si capisce se sorge o tramonta */}
        <circle cx="1180" cy="660" r="330" fill="url(#fs-sun)" />
        <circle cx="1180" cy="660" r="66" fill="#fff3d6" opacity="0.9" />
        {/* Nuvole piatte */}
        {[[260, 220, 180], [980, 170, 140], [1360, 300, 120], [560, 340, 110]].map(([x, y, w], i) => (
          <g key={i} className="fs-cloud" style={{ animationDelay: `${-i * 9}s` }} opacity="0.8">
            <rect x={x - w / 2} y={y} width={w} height="22" rx="11" fill="#f7e2c2" />
            <rect x={x - w / 4} y={y - 14} width={w / 2} height="22" rx="11" fill="#fbefd9" />
          </g>
        ))}

        {/* Isolette lontane */}
        <Block x={560} y={470} a={40} b={40} h={26} top={C.tealTop} left={C.tealLight} right={C.tealDark} />
        <Block x={1060} y={430} a={34} b={34} h={22} top={C.roseTop} left={C.roseLight} right={C.roseDark} />

        {/* A sinistra: una terrazza, una torre col tetto a punta, una scalinata e un albero */}
        <Block x={250} y={780} a={150} b={150} h={60} top={C.roseTop} left={C.roseLight} right={C.roseDark} />
        <Block x={230} y={710} a={46} b={46} h={230} top={C.stoneTop} left={C.stoneLight} right={C.stoneDark} />
        <path d="M190 446 L 230 396 L 230 410 L 190 460 Z" fill={C.tealLight} />
        <path d="M230 396 L 270 446 L 270 460 L 230 410 Z" fill={C.tealDark} />
        <path d="M190 446 L 230 396 L 270 446 L 230 470 Z" fill={C.tealTop} />
        <rect x="222" y="560" width="14" height="26" rx="7" fill={C.gold} opacity="0.9" />
        {[0, 1, 2, 3, 4].map((i) => (
          <Block key={i} x={340 + i * 22} y={752 - i * 13} a={40} b={20} h={10 + i * 12} top={C.sandTop} left={C.sandLight} right={C.sandDark} />
        ))}
        <rect x="118" y="680" width="8" height="46" fill={C.roseDark} />
        <circle cx="122" cy="660" r="34" fill={C.tealLight} />
        <circle cx="132" cy="650" r="20" fill={C.tealTop} />

        {/* A destra: un arco tra due pilastri e una torre con la cupola */}
        <Block x={1360} y={800} a={170} b={170} h={70} top={C.sandTop} left={C.sandLight} right={C.sandDark} />
        <Block x={1300} y={740} a={30} b={30} h={150} top={C.roseTop} left={C.roseLight} right={C.roseDark} />
        <Block x={1430} y={710} a={30} b={30} h={150} top={C.roseTop} left={C.roseLight} right={C.roseDark} />
        <path d="M1300 576 C 1320 520, 1410 500, 1430 546" fill="none" stroke={C.roseLight} strokeWidth="20" />
        <Block x={1490} y={780} a={40} b={40} h={190} top={C.stoneTop} left={C.stoneLight} right={C.stoneDark} />
        <path d="M1456 571 C 1456 530, 1524 530, 1524 571 Z" fill={C.tealLight} />
        <circle cx="1490" cy="530" r="5" fill={C.gold} />

        {/* Terrazza su cui poggia la fontana */}
        <path d="M0 860 L 800 770 L 1600 860 L 1600 1000 L 0 1000 Z" fill={C.stoneLight} />
        <path d="M0 860 L 800 770 L 1600 860 L 800 950 Z" fill={C.stoneTop} />
        <rect width="1600" height="1000" fill="url(#fs-haze)" />

        {/* Lucciole lontane */}
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <circle key={i} className="fs-firefly" cx={180 + i * 210} cy={580 + ((i * 53) % 160)} r="2.4" fill="#fff1c4" style={{ animationDelay: `${i * 1.4}s`, animationDuration: `${10 + (i % 4) * 2}s` }} />
        ))}
      </svg>

      <div className="fountain-wrap" style={{ left: f.left, top: f.top, width: f.width, height: f.height }}>
        <Fountain />
      </div>
    </div>
  );
}

function Fountain() {
  // Getti d'acqua: nastri piatti con righe di luce che scendono da una vasca all'altra.
  const upper = [-56, -28, 0, 28, 56];
  const lower = [-120, -80, -40, 0, 40, 80, 120];
  return (
    <svg className="fountain-svg" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMax meet">
      {/* Basamento e vasca grande */}
      <Prism cx={400} cy={880} r={340} h={70} n={4} rot={0} top={C.sandTop} light={C.sandLight} dark={C.sandDark} />
      <Prism cx={400} cy={830} r={270} h={48} top={C.stoneTop} light={C.stoneLight} dark={C.stoneDark} />
      <Prism cx={400} cy={826} r={244} h={0} top={C.water} light={C.water} dark={C.water} />
      {[0, 1, 2].map((i) => (
        <ellipse key={i} className="fn-ripple" cx="400" cy="826" rx="200" ry="70" fill="none" stroke="#f0fffc" strokeWidth="2" style={{ animationDelay: `${i * 2.3}s` }} />
      ))}

      {/* Colonna */}
      <Prism cx={400} cy={600} r={30} h={226} top={C.roseTop} light={C.roseLight} dark={C.roseDark} />

      {/* Getti verso la vasca grande */}
      {lower.map((dx, i) => (
        <g key={`l${dx}`}>
          <rect x={400 + dx * 1.05 - 6} y={600} width="12" height="222" fill={C.waterDeep} opacity="0.55" />
          <line className="fn-fall" x1={400 + dx * 1.05} y1={600} x2={400 + dx * 1.05} y2={822} stroke="#f2fffd" strokeWidth="2.4" style={{ animationDelay: `${i * 0.4}s` }} />
        </g>
      ))}

      {/* Vasca di mezzo */}
      <Prism cx={400} cy={575} r={170} h={36} top={C.tealTop} light={C.tealLight} dark={C.tealDark} />
      <Prism cx={400} cy={572} r={148} h={0} top={C.water} light={C.water} dark={C.water} />
      {[0, 1].map((i) => (
        <ellipse key={i} className="fn-ripple" cx="400" cy="572" rx="120" ry="42" fill="none" stroke="#f0fffc" strokeWidth="1.6" style={{ animationDelay: `${i * 2.8 + 1}s` }} />
      ))}

      {/* Stelo superiore */}
      <Prism cx={400} cy={400} r={18} h={172} top={C.stoneTop} light={C.stoneLight} dark={C.stoneDark} />

      {/* Getti verso la vasca di mezzo */}
      {upper.map((dx, i) => (
        <g key={`u${dx}`}>
          <rect x={400 + dx * 1.1 - 4.5} y={406} width="9" height="164" fill={C.waterDeep} opacity="0.55" />
          <line className="fn-fall" x1={400 + dx * 1.1} y1={406} x2={400 + dx * 1.1} y2={570} stroke="#f2fffd" strokeWidth="1.8" style={{ animationDelay: `${i * 0.5}s` }} />
        </g>
      ))}

      {/* Vasca alta: qui dorme la lucciola */}
      <Prism cx={400} cy={380} r={92} h={26} top={C.roseTop} light={C.roseLight} dark={C.roseDark} />
      <Prism cx={400} cy={378} r={76} h={0} top={C.water} light={C.water} dark={C.water} />
      <ellipse className="fn-ripple" cx="400" cy="378" rx="60" ry="22" fill="none" stroke="#f0fffc" strokeWidth="1.2" />
    </svg>
  );
}
