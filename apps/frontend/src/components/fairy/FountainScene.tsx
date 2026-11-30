import { useEffect, useMemo, useRef } from 'react';

/**
 * Lo sfondo dopo l'accesso: un giardino di notte con una fontana di pietra
 * e l'acqua che scorre lenta. Il cielo e il giardino riempiono lo schermo;
 * la fontana sta in basso al centro, con la stessa misura che usa la fata per sedersi sopra.
 */

/** Dove sta la fontana sullo schermo: serve alla fata per posarsi sulla vasca più alta. */
export function fountainLayout(vw: number, vh: number) {
  const height = Math.min(vh * 0.74, vw * 1.25, 860);
  const width = height * 0.8;
  const left = vw / 2 - width / 2;
  const top = vh - height;
  // La vasca più alta, nel disegno (800 × 1000), è a (400, 372).
  return { width, height, left, top, bowlX: left + width / 2, bowlY: top + height * 0.372 };
}

/** Stelle sempre uguali (niente Math.random in render: non tremolano a ogni aggiornamento). */
function seeded(n: number) {
  let s = 1234567;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, () => ({ x: rnd() * 1600, y: rnd() * 520, r: 0.4 + rnd() * 1.3, d: rnd() * 6, o: 0.35 + rnd() * 0.6 }));
}

export function FountainScene({ vw, vh }: { vw: number; vh: number }) {
  const stars = useMemo(() => seeded(140), []);
  const f = fountainLayout(vw, vh);

  return (
    <div className="fountain-scene" aria-hidden="true">
      <svg className="fountain-sky" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="fs-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#05040d" />
            <stop offset="45%" stopColor="#120d22" />
            <stop offset="78%" stopColor="#2a1b1a" />
            <stop offset="100%" stopColor="#3b2712" />
          </linearGradient>
          <radialGradient id="fs-moon" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff6dc" stopOpacity="0.95" />
            <stop offset="18%" stopColor="#f7e2a8" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#f0c96a" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fs-pool" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f6cf73" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#f6cf73" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="fs-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1d140c" />
            <stop offset="100%" stopColor="#0a0705" />
          </linearGradient>
        </defs>
        <rect width="1600" height="1000" fill="url(#fs-sky)" />
        {stars.map((st, i) => (
          <circle key={i} className={i % 5 === 0 ? 'fs-star twinkle' : 'fs-star'} cx={st.x} cy={st.y} r={st.r} fill="#fff6dc" opacity={st.o} style={{ animationDelay: `${st.d}s` }} />
        ))}
        <circle cx="1270" cy="170" r="130" fill="url(#fs-moon)" opacity="0.55" />
        <circle cx="1270" cy="170" r="34" fill="#fff7e2" opacity="0.92" />
        <circle cx="1282" cy="162" r="30" fill="#14102a" opacity="0.88" />

        {/* Colline e alberi lontani */}
        <path d="M0 700 C 180 640, 330 660, 470 630 C 640 595, 760 650, 900 625 C 1060 598, 1220 640, 1380 615 C 1480 600, 1560 620, 1600 612 L 1600 1000 L 0 1000 Z" fill="#100b10" />
        {[120, 260, 1330, 1480].map((x, i) => (
          <path key={x} d={`M${x} ${760 - (i % 2) * 30} C ${x - 22} ${640}, ${x - 8} ${470 + i * 12}, ${x} ${430 + i * 14} C ${x + 8} ${470 + i * 12}, ${x + 22} ${640}, ${x} ${760 - (i % 2) * 30} Z`} fill="#0b080c" />
        ))}
        {/* Colonnato in ombra, con un filo di luce dorata sui bordi */}
        {[330, 450, 1150, 1270].map((x) => (
          <g key={x}>
            <rect x={x - 16} y="470" width="32" height="300" fill="#140e0c" />
            <rect x={x - 22} y="458" width="44" height="16" fill="#1a120d" />
            <rect x={x + 14} y="474" width="2" height="296" fill="#f0c96a" opacity="0.12" />
          </g>
        ))}
        <path d="M314 470 C 314 400, 466 400, 466 470 M1134 470 C 1134 400, 1286 400, 1286 470" fill="none" stroke="#1a120d" strokeWidth="18" />
        {/* Siepi e terrazza */}
        <path d="M0 770 C 120 740, 260 760, 420 745 L 1180 745 C 1340 760, 1480 740, 1600 770 L 1600 1000 L 0 1000 Z" fill="url(#fs-ground)" />
        <ellipse cx="800" cy="930" rx="560" ry="80" fill="url(#fs-pool)" />
        {/* Lucciole */}
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <circle key={i} className="fs-firefly" cx={160 + i * 165} cy={620 + ((i * 37) % 160)} r="2.2" fill="#ffe7a0" style={{ animationDelay: `${i * 1.3}s`, animationDuration: `${9 + (i % 4) * 2}s` }} />
        ))}
      </svg>

      <div className="fountain-wrap" style={{ left: f.left, top: f.top, width: f.width, height: f.height }}>
        <Fountain />
        <WaterMist />
      </div>
    </div>
  );
}

function Fountain() {
  // Getti d'acqua: dai bordi della vasca alta a quella di mezzo, e da quella di mezzo al bacino.
  const upperFalls = [-86, -70, -52, 52, 70, 86];
  const lowerFalls = [-182, -160, -134, -104, 104, 134, 160, 182];
  return (
    <svg className="fountain-svg" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="fn-stone" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#2a2018" />
          <stop offset="35%" stopColor="#5a4734" />
          <stop offset="55%" stopColor="#77603f" />
          <stop offset="100%" stopColor="#241b13" />
        </linearGradient>
        <linearGradient id="fn-stone-v" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a88a5e" />
          <stop offset="100%" stopColor="#3a2c1e" />
        </linearGradient>
        <linearGradient id="fn-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff6da" stopOpacity="0.75" />
          <stop offset="60%" stopColor="#cfe6f2" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#bcd8ea" stopOpacity="0.15" />
        </linearGradient>
        <radialGradient id="fn-surface" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#fff1c4" stopOpacity="0.55" />
          <stop offset="60%" stopColor="#6d8ea0" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#24323a" stopOpacity="0.8" />
        </radialGradient>
        <filter id="fn-soft" x="-50%" y="-5%" width="200%" height="110%">
          <feGaussianBlur stdDeviation="0.9" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="fn-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      {/* Bacino */}
      <path d="M50 860 L 70 955 C 200 990, 600 990, 730 955 L 750 860 Z" fill="url(#fn-stone)" />
      <ellipse cx="400" cy="860" rx="350" ry="62" fill="url(#fn-stone-v)" />
      <ellipse cx="400" cy="858" rx="322" ry="48" fill="url(#fn-surface)" />
      {[0, 1, 2].map((i) => (
        <ellipse key={i} className="fn-ripple" cx="400" cy="858" rx="300" ry="42" fill="none" stroke="#fff3cc" strokeWidth="1.2" style={{ animationDelay: `${i * 2.3}s` }} />
      ))}
      <path d="M70 900 C 220 935, 580 935, 730 900" fill="none" stroke="#c9a46a" strokeOpacity="0.25" strokeWidth="2" />

      {/* Colonna */}
      <path d="M372 856 C 360 760, 386 700, 380 600 L 420 600 C 414 700, 440 760, 428 856 Z" fill="url(#fn-stone)" />
      <ellipse cx="400" cy="720" rx="30" ry="7" fill="#7d6547" opacity="0.7" />

      {/* Getti verso il bacino */}
      {lowerFalls.map((dx, i) => (
        <path
          key={`l${dx}`}
          className="fn-fall"
          filter="url(#fn-soft)"
          d={`M${400 + dx} 588 C ${400 + dx * 1.18} 640, ${400 + dx * 1.3} 760, ${400 + dx * 1.34} 852`}
          fill="none"
          stroke="url(#fn-water)"
          strokeWidth={i % 2 ? 2.4 : 3.2}
          strokeLinecap="round"
          style={{ animationDelay: `${i * 0.37}s` }}
        />
      ))}

      {/* Vasca di mezzo */}
      <path d="M200 572 C 230 640, 330 668, 400 668 C 470 668, 570 640, 600 572 Z" fill="url(#fn-stone)" />
      <ellipse cx="400" cy="572" rx="200" ry="30" fill="url(#fn-stone-v)" />
      <ellipse cx="400" cy="570" rx="184" ry="23" fill="url(#fn-surface)" />
      {[0, 1].map((i) => (
        <ellipse key={i} className="fn-ripple" cx="400" cy="570" rx="170" ry="20" fill="none" stroke="#fff3cc" strokeWidth="1" style={{ animationDelay: `${i * 2.8 + 1}s` }} />
      ))}
      {[-150, -90, -30, 30, 90, 150].map((dx) => (
        <path key={dx} d={`M${400 + dx - 10} 622 q 10 14 20 0`} fill="none" stroke="#c9a46a" strokeOpacity="0.3" strokeWidth="2" />
      ))}

      {/* Stelo superiore */}
      <path d="M386 570 C 380 500, 394 460, 390 400 L 410 400 C 406 460, 420 500, 414 570 Z" fill="url(#fn-stone)" />

      {/* Getti verso la vasca di mezzo */}
      {upperFalls.map((dx, i) => (
        <path
          key={`u${dx}`}
          className="fn-fall"
          filter="url(#fn-soft)"
          d={`M${400 + dx} 386 C ${400 + dx * 1.15} 420, ${400 + dx * 1.3} 500, ${400 + dx * 1.36} 562`}
          fill="none"
          stroke="url(#fn-water)"
          strokeWidth={i % 2 ? 2 : 2.8}
          strokeLinecap="round"
          style={{ animationDelay: `${i * 0.45}s` }}
        />
      ))}

      {/* Vasca alta, a forma di loto: qui dorme la fata */}
      <path d="M302 380 C 320 420, 360 436, 400 436 C 440 436, 480 420, 498 380 Z" fill="url(#fn-stone)" />
      {[-80, -48, -16, 16, 48, 80].map((dx) => (
        <path key={dx} d={`M${400 + dx - 14} 384 C ${400 + dx - 10} 408, ${400 + dx + 10} 408, ${400 + dx + 14} 384`} fill="none" stroke="#c9a46a" strokeOpacity="0.35" strokeWidth="2" />
      ))}
      <ellipse cx="400" cy="380" rx="100" ry="17" fill="url(#fn-stone-v)" />
      <ellipse cx="400" cy="379" rx="90" ry="12" fill="url(#fn-surface)" />
      <ellipse className="fn-ripple" cx="400" cy="379" rx="80" ry="10" fill="none" stroke="#fff3cc" strokeWidth="0.8" />
      {/* Bordi illuminati dalla luce della fata */}
      <path d="M300 380 C 330 365, 470 365, 500 380" fill="none" stroke="#ffe6a0" strokeOpacity="0.55" strokeWidth="2" filter="url(#fn-blur)" />
      <path d="M200 572 C 260 545, 540 545, 600 572" fill="none" stroke="#ffe6a0" strokeOpacity="0.35" strokeWidth="2.5" filter="url(#fn-blur)" />
      <path d="M50 860 C 180 805, 620 805, 750 860" fill="none" stroke="#ffe6a0" strokeOpacity="0.22" strokeWidth="3" filter="url(#fn-blur)" />
    </svg>
  );
}

/** Spruzzi e goccioline dove l'acqua cade: canvas sopra la fontana. */
function WaterMist() {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    // Punti dove cade l'acqua, nelle coordinate del disegno (800 × 1000).
    const spots = [
      ...[-86, -70, -52, 52, 70, 86].map((dx) => [400 + dx * 1.36, 564]),
      ...[-182, -160, -134, -104, 104, 134, 160, 182].map((dx) => [400 + dx * 1.34, 852]),
    ];
    type D = { x: number; y: number; vx: number; vy: number; life: number; max: number };
    const drops: D[] = [];
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = canvas.width;
      const h = canvas.height;
      const sx = w / 800;
      const sy = h / 1000;
      for (const [x, y] of spots) {
        if (Math.random() < 0.35) {
          drops.push({ x: x * sx, y: y * sy, vx: (Math.random() - 0.5) * 30 * sx, vy: -(12 + Math.random() * 28) * sy, life: 0, max: 0.5 + Math.random() * 0.6 });
        }
      }
      ctx.clearRect(0, 0, w, h);
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life += dt;
        if (d.life > d.max) {
          drops.splice(i, 1);
          continue;
        }
        d.vy += 90 * sy * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        const a = (1 - d.life / d.max) * 0.7;
        ctx.fillStyle = `rgba(255, 244, 214, ${a})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, 1.1 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, []);
  return <canvas ref={ref} className="fountain-mist" />;
}
