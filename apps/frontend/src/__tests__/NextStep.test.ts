import { nextStep, untilLabel } from '../components/fairy/NextStep';

const at = (h: number, m = 0) => new Date(2026, 11, 2, h, m);

describe('il prossimo passo', () => {
  it('di mattina, senza intenzione: adesso', () => {
    expect(nextStep({ morning: false, evening: false }, at(9))).toEqual({ kind: 'morning', at: null, tomorrow: false });
  });

  it('fatta l’intenzione: la chiusura alle 17', () => {
    const s = nextStep({ morning: true, evening: false }, at(14, 30));
    expect(s.kind).toBe('evening');
    expect(s.at?.getHours()).toBe(17);
  });

  it('di sera la chiusura è subito, anche se l’intenzione è saltata', () => {
    expect(nextStep({ morning: false, evening: false }, at(20))).toMatchObject({ kind: 'evening', at: null });
  });

  it('fatto tutto: l’intenzione di domani alle 5', () => {
    const s = nextStep({ morning: true, evening: true }, at(22));
    expect(s).toMatchObject({ kind: 'morning', tomorrow: true });
    expect(s.at?.getDate()).toBe(3);
    expect(s.at?.getHours()).toBe(5);
  });

  it('prima dell’alba si aspetta le 5', () => {
    expect(nextStep({ morning: false, evening: false }, at(4, 30)).at?.getHours()).toBe(5);
  });

  it('dice quanto manca in ore e minuti', () => {
    const t = (k: string, p?: Record<string, string | number>) => `${k}:${JSON.stringify(p)}`;
    expect(untilLabel(9 * 60000, t)).toBe('nextStep.inMinutes:{"m":9}');
    expect(untilLabel(2 * 3600000, t)).toBe('nextStep.inHours:{"h":2}');
    expect(untilLabel(2 * 3600000 + 14 * 60000, t)).toBe('nextStep.inHoursMinutes:{"h":2,"m":14}');
  });
});
