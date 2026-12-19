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
