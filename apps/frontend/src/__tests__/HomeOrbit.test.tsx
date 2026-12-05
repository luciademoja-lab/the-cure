import { fireEvent, render, screen } from '@testing-library/react';
import { HomeOrbit, isRoom, orbitAngle, orbitItems } from '../components/fairy/HomeOrbit';

describe('il cerchio attorno alla fontana', () => {
  const t = (k: string) => k;

  it('mostra solo le stanze scoperte, senza la chat, Lore dal secondo livello e sempre il profilo', () => {
    const items = orbitItems(['journal', 'daily-light', 'tarot'], t);
    expect(items.map((i) => i.key)).toEqual(['daily-light', 'tarot', 'lore', 'profile']);
    expect(orbitItems(['journal', 'daily-light'], t, false).map((i) => i.key)).toEqual(['daily-light', 'profile']);
  });

  it('il diario resta una pagina, le altre sono finestre', () => {
    expect(isRoom('tarot')).toBe(true);
    expect(isRoom('profile')).toBe(true);
    expect(isRoom('diary')).toBe(false);
    expect(isRoom(null)).toBe(false);
  });

  it('le icone non hanno testo ma un nome leggibile, e aprono la stanza', () => {
    const onPick = vi.fn();
    render(<HomeOrbit items={orbitItems(['daily-light'], t)} cx={100} cy={100} radius={80} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button', { name: 'nav.dailyLight' }));
    expect(onPick).toHaveBeenCalledWith('daily-light');
  });
});

describe('il cerchio attorno alla lucina', () => {
  it('nessun medaglione sta proprio sopra la lucina: con due voci stanno ai lati', () => {
    expect(Math.cos(orbitAngle(0, 2))).toBeCloseTo(1);
    expect(Math.cos(orbitAngle(1, 2))).toBeCloseTo(-1);
    for (let n = 1; n <= 8; n++) {
      for (let i = 0; i < n; i++) expect(Math.sin(orbitAngle(i, n))).toBeGreaterThan(-0.99);
    }
  });
});
