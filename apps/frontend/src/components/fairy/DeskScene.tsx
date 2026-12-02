/**
 * Lo sfondo del Diario: una scrivania di legno davanti a una finestra, con la stessa luce
 * tra alba e tramonto della fontana. Il quaderno ci sta sopra; attorno una lampada, una tazza, una pianta e la penna.
 */
export function DeskScene() {
  return (
    <div className="desk-scene" aria-hidden="true">
      <svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="ds-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e9cfc6" />
            <stop offset="100%" stopColor="#f3dccd" />
          </linearGradient>
          <linearGradient id="ds-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9d8fbf" />
            <stop offset="55%" stopColor="#e5b2b9" />
            <stop offset="100%" stopColor="#fbd6b2" />
          </linearGradient>
          <linearGradient id="ds-wood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b98a68" />
            <stop offset="100%" stopColor="#94664a" />
          </linearGradient>
          <radialGradient id="ds-lamp" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff3cf" stopOpacity="0.85" />
            <stop offset="45%" stopColor="#ffe0a6" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#ffd59a" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ds-window-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffe9d2" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#ffe9d2" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Parete e finestra */}
        <rect width="1600" height="1000" fill="url(#ds-wall)" />
        <rect x="560" y="70" width="480" height="420" rx="14" fill="#f9ece4" />
        <rect x="584" y="94" width="432" height="372" rx="6" fill="url(#ds-sky)" />
        <circle cx="900" cy="400" r="56" fill="#fff1d6" opacity="0.9" />
        <path d="M584 380 Q 700 330 800 372 T 1016 350 L 1016 466 L 584 466 Z" fill="#d9a7b3" opacity="0.8" />
        <path d="M584 420 Q 720 390 860 420 T 1016 410 L 1016 466 L 584 466 Z" fill="#c792a2" opacity="0.8" />
        <rect x="796" y="94" width="8" height="372" fill="#f9ece4" />
        <rect x="584" y="276" width="432" height="8" fill="#f9ece4" />
        <ellipse cx="800" cy="560" rx="520" ry="200" fill="url(#ds-window-glow)" />

        {/* Mensola con libri */}
        <rect x="130" y="250" width="300" height="14" rx="4" fill="#c9a084" />
        {[
          [150, 44, '#c7a0b0'],
          [196, 36, '#9fc9c2'],
          [234, 50, '#e8c28e'],
          [286, 30, '#d9a7b3'],
        ].map(([x, h, c], i) => (
          <rect key={i} x={x as number} y={250 - 120 + (50 - (h as number))} width={(h as number) * 0.8} height={120 - (50 - (h as number))} rx="3" fill={c as string} />
        ))}
        <path d="M340 250 c 0 -40 30 -60 54 -40 c -10 10 -20 30 -14 40 Z" fill="#9fc9c2" />

        {/* Scrivania */}
        <path d="M0 640 L 1600 640 L 1600 1000 L 0 1000 Z" fill="url(#ds-wood)" />
        <rect x="0" y="626" width="1600" height="22" fill="#c99a76" />
        {[700, 760, 840, 930].map((y, i) => (
          <path key={i} d={`M0 ${y} C 400 ${y - 12}, 900 ${y + 14}, 1600 ${y - 6}`} fill="none" stroke="#a7795a" strokeWidth="2" opacity="0.35" />
        ))}

        {/* Lampada a sinistra */}
        <ellipse cx="250" cy="560" rx="260" ry="200" fill="url(#ds-lamp)" />
        <rect x="236" y="470" width="14" height="160" rx="6" fill="#7b6a73" />
        <ellipse cx="243" cy="632" rx="60" ry="12" fill="#6f5e67" />
        <path d="M170 470 L 316 470 L 286 400 L 200 400 Z" fill="#d99aa8" />
        <path d="M170 470 L 316 470" stroke="#fff3cf" strokeWidth="4" />

        {/* Tazza */}
        <ellipse cx="1260" cy="700" rx="48" ry="12" fill="#7f5841" opacity="0.4" />
        <path d="M1220 640 L 1300 640 L 1292 700 Q 1260 712 1228 700 Z" fill="#f4e3dc" />
        <ellipse cx="1260" cy="640" rx="40" ry="10" fill="#d7b39c" />
        <path d="M1300 652 c 26 0 26 34 -6 34" fill="none" stroke="#f4e3dc" strokeWidth="7" />
        <path className="desk-steam" d="M1252 626 c -10 -20 10 -30 0 -50 M1270 626 c -10 -20 10 -30 0 -50" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.6" />

        {/* Pianta a destra */}
        <path d="M1420 640 L 1500 640 L 1490 720 L 1430 720 Z" fill="#e8c2b0" />
        {[
          'M1460 640 C 1440 580 1400 560 1380 520 C 1420 540 1450 580 1460 640',
          'M1460 640 C 1470 570 1510 540 1540 520 C 1520 570 1490 600 1460 640',
          'M1460 640 C 1458 580 1462 530 1470 480 C 1480 540 1472 590 1460 640',
        ].map((d, i) => (
          <path key={i} d={d} fill="#9fc9c2" stroke="#7fb3ad" strokeWidth="2" />
        ))}

        {/* Penna */}
        <g transform="rotate(-18 1150 860)">
          <rect x="1040" y="852" width="220" height="12" rx="6" fill="#5f4a6b" />
          <path d="M1260 852 L 1290 858 L 1260 864 Z" fill="#e6c27a" />
        </g>
      </svg>
    </div>
  );
}
