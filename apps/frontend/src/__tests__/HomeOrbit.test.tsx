import { fireEvent, render, screen } from '@testing-library/react';
import { HomeOrbit, isRoom, orbitItems } from '../components/fairy/HomeOrbit';

describe('il cerchio attorno alla fontana', () => {
  const t = (k: string) => k;

  it('mostra solo le stanze scoperte, senza la chat, e sempre il profilo', () => {
    const items = orbitItems(['journal', 'daily-light', 'tarot'], t);
    expect(items.map((i) => i.key)).toEqual(['daily-light', 'tarot', 'profile']);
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
