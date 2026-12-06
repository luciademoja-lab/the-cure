import { describe, expect, it } from 'vitest';
import { nextAction, type DiscoveryFacts } from '../discovery';
import { chatLanguage } from '../locale';

const base: DiscoveryFacts = { discovered: ['journal', 'daily-light'], journalEntries: 0, hasTarotReading: false, activeDays: 1, access: { done: [], esoteric: true }, commitments: { today: 'Una cosa', pending: null } };
const today = (t: Partial<NonNullable<DiscoveryFacts['today']>>) => ({
  ...base,
  today: { hour: 10, morning: false, evening: false, tarot: false, ...t },
});

describe('il prossimo passo', () => {
  it('chi non ha ancora la Daily Light parte da lì', () => {
    expect(nextAction({ ...base, discovered: ['journal'] })).toContain('[[pagina:daily-light]]');
  });

  it('di mattina propone l’intenzione, di sera la chiusura', () => {
    expect(nextAction(today({ hour: 9 }))).toMatch(/intenzione del mattino/);
    expect(nextAction(today({ hour: 21, morning: true }))).toMatch(/chiusura della giornata.*lettura di tre carte/s);
  });

  it('fatte entrambe, le carte di oggi (solo con il lato esoterico); poi il Percorso', () => {
    expect(nextAction(today({ hour: 21, morning: true, evening: true }))).toContain('[[pagina:tarot]]');
    expect(nextAction({ ...today({ hour: 21, morning: true, evening: true }), access: { done: [], esoteric: false } })).not.toContain('tarot');
    expect(nextAction({ ...today({ hour: 21, morning: true, evening: true, tarot: true }), journalEntries: 2 })).toContain('[[pagina:path]]');
  });

  it('non lascia mai il vuoto: c’è sempre una cosa piccola', () => {
    const action = nextAction(today({ hour: 22, morning: true, evening: true, tarot: true }));
    expect(action).toMatch(/meditazione/);
  });

  it('prima di tutto l’impegno di ieri; poi, se manca, quello di oggi', () => {
    expect(nextAction({ ...today({ hour: 9 }), commitments: { today: null, pending: { text: 'Chiamare mia madre', day: '2026-12-05' } } })).toContain('«Chiamare mia madre»');
    expect(nextAction({ ...today({ hour: 9 }), commitments: { today: null, pending: null } })).toMatch(/impegno di oggi/);
  });
});

describe('la lingua della chat', () => {
  it('segue quello che la persona scrive, non i menu', () => {
    expect(chatLanguage(['Ciao, che giorno è oggi?', 'vorrei continuare a lavorare sulla app'], 'en')).toBe('it');
    expect(chatLanguage(['I would like to know what this is', 'thanks, and what is next?'], 'it')).toBe('en');
    expect(chatLanguage(['ok'], 'it')).toBe('it');
  });
});
