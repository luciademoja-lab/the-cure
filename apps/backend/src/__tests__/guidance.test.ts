import { describe, expect, it } from 'vitest';
import { nextAction, type DiscoveryFacts } from '../discovery';
import { chatLanguage } from '../locale';

const base: DiscoveryFacts = { discovered: ['journal', 'daily-light'], journalEntries: 0, hasTarotReading: false, activeDays: 1, level: 7 };
const today = (t: Partial<NonNullable<DiscoveryFacts['today']>>) => ({
  ...base,
  today: { hour: 10, morning: false, evening: false, tarot: false, lightPoints: 0, nextLevelAt: 20, openQuestion: null, ...t },
});

describe('il prossimo passo', () => {
  it('chi non ha ancora la Daily Light parte da lì', () => {
    expect(nextAction({ ...base, discovered: ['journal'] })).toContain('[[pagina:daily-light]]');
  });

  it('di mattina propone l’intenzione, di sera la chiusura', () => {
    expect(nextAction(today({ hour: 9 }))).toMatch(/intenzione del mattino/);
    expect(nextAction(today({ hour: 21, morning: true }))).toMatch(/chiusura della giornata.*lettura di tre carte/s);
  });

  it('fatte entrambe, le carte di oggi; poi la domanda del Percorso', () => {
    expect(nextAction(today({ hour: 21, morning: true, evening: true }))).toContain('[[pagina:tarot]]');
    expect(nextAction(today({ hour: 21, morning: true, evening: true, tarot: true, openQuestion: 'Chi ascolti?' }))).toContain(
      '[[pagina:path]]'
    );
  });

  it('non lascia mai il vuoto: c’è sempre una cosa piccola', () => {
    const action = nextAction(today({ hour: 22, morning: true, evening: true, tarot: true }));
    expect(action).toMatch(/meditazione/);
  });

  it('dice quanti punti mancano al prossimo livello', () => {
    expect(nextAction(today({ hour: 9, lightPoints: 12, nextLevelAt: 20 }))).toContain('8 punti luce');
  });
});

describe('la lingua della chat', () => {
  it('segue quello che la persona scrive, non i menu', () => {
    expect(chatLanguage(['Ciao, che giorno è oggi?', 'vorrei continuare a lavorare sulla app'], 'en')).toBe('it');
    expect(chatLanguage(['I would like to know what this is', 'thanks, and what is next?'], 'it')).toBe('en');
    expect(chatLanguage(['ok'], 'it')).toBe('it');
  });
});
