import { describe, expect, it } from 'vitest';
import { ELAYRA_WHY_AND_GUIDE } from '../elayra.prompt';

describe('E07 accoglienza del profilo nuovo', () => {
  const guide = ELAYRA_WHY_AND_GUIDE;
  it('distingue il profilo davvero nuovo dalla chat da ospite importata', () => {
    expect(guide).toContain('PROFILO DAVVERO NUOVO');
    expect(guide).toContain('CHAT DA OSPITE IMPORTATA');
  });
  it('non inventa memoria', () => {
    expect(guide).toMatch(/non dire mai "mi ricordo"/);
    expect(guide).toMatch(/non aggiungere ricordi/);
  });
  it('una sola proposta e la scelta di partire o no', () => {
    expect(guide).toMatch(/UNA sola proposta utile/);
    expect(guide).toMatch(/può partire da lì, parlarti di altro o fermarsi qui/);
  });
  it('il saluto descritto è quello vero (chiede il nome), non uno vecchio', () => {
    expect(guide).not.toContain('Quando te la senti, partiamo.');
  });
});

describe('E08 tema scelto dalla persona', () => {
  const guide = ELAYRA_WHY_AND_GUIDE;
  it('primo percorso: una conversazione difficile, tema suo, esempi solo facoltativi', () => {
    expect(guide).toMatch(/preparare insieme una conversazione difficile della sua vita: il tema lo sceglie lei/);
    expect(guide).toMatch(/esempi facoltativi, «dire di no», «chiedere qualcosa», «chiarire un malinteso»/);
    expect(guide).toMatch(/Non scegliere tu il tema/);
  });
  it('la Daily Light non è più la proposta del primo saluto', () => {
    const start = guide.indexOf('1. Quando la persona risponde al saluto');
    const firstStep = guide.slice(start, guide.indexOf('\n2. ', start));
    expect(firstStep.length).toBeGreaterThan(200);
    expect(firstStep).not.toContain('[[pagina:daily-light]]');
  });
});
