/**
 * Lo sfondo dopo l'accesso: niente disegni. Un campo di luce calda, opaca, e attorno alla lucina
 * due anelli sottilissimi dove ruotano le stanze. La sola cosa che brilla è lei.
 * (Il nome "fontana" resta solo per la geometria: è il punto attorno a cui tutto si dispone.)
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

/** Gli anelli attorno alla lucina sveglia e il suo alone: centrati sul cerchio delle stanze. */
export function FountainScene({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <div className="light-field" aria-hidden="true">
      <span className="light-field-glow" style={{ left: cx, top: cy }} />
      <span className="light-field-ring" style={{ left: cx, top: cy, width: r * 2, height: r * 2 }} />
      <span className="light-field-ring is-inner" style={{ left: cx, top: cy, width: r * 1.45, height: r * 1.45 }} />
    </div>
  );
}
