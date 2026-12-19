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
    // Il primo passo vero e proprio finisce dove inizia la prima azione (1b).
    const firstStep = guide.slice(start, guide.indexOf('\n1b. ', start));
    expect(firstStep.length).toBeGreaterThan(200);
    expect(firstStep).not.toContain('[[pagina:daily-light]]');
  });
});

describe('E09 la prima azione completa', () => {
  const guide = ELAYRA_WHY_AND_GUIDE;
  it('dalla situazione a una frase concreta che rispetta tono e vincoli', () => {
    expect(guide).toMatch(/con chi, cosa vuole ottenere, cosa deve evitare \(tono, cose da non dire, limiti\)/);
    expect(guide).toMatch(/UNA frase concreta/);
  });
  it('la frase è sua: modificarla, dirla da sola o non usarla; nessun invio a terzi', () => {
    expect(guide).toMatch(/può cambiarla come vuole/);
    expect(guide).toMatch(/dirla per conto suo quando vuole, o non usarla affatto/);
    expect(guide).toMatch(/Tu non mandi messaggi a nessuno e non ti offri di farlo/);
  });
});

describe('E10 primo passo e fine sessione coerenti', () => {
  const guide = ELAYRA_WHY_AND_GUIDE;
  const step = guide.slice(guide.indexOf('1c. IL PRIMO PASSO E LA FINE'), guide.indexOf('\n2. ', guide.indexOf('1c.')));
  it('un solo prossimo passo applicabile oppure fermarsi', () => {
    expect(step).toMatch(/UN solo prossimo passo/);
    expect(step).toMatch(/oppure ci fermiamo qui/);
  });
  it('la Daily Light solo se calza e disponibile, con il pulsante che la apre; mai forzata', () => {
    expect(step).toContain('[[pagina:daily-light]]');
    expect(step).toMatch(/non è obbligatoria/);
  });
  it('niente sblocchi inventati e il contesto non si perde', () => {
    expect(step).toMatch(/Non dire mai che si è aperta o sbloccata una stanza se il contesto non lo dice/);
    expect(step).toMatch(/resta qui/);
    expect(step).toContain('[[saluto]]');
  });
});

import { buildElayraSystemPrompt } from '../elayra.prompt';

describe('E19 fatti della persona e letture di Elayra', () => {
  it('le regole separano fatti e letture, e la correzione della persona vince', () => {
    expect(ELAYRA_WHY_AND_GUIDE).toContain('FATTI E LETTURE');
    expect(ELAYRA_WHY_AND_GUIDE).toMatch(/sono tue letture, non fatti/);
    expect(ELAYRA_WHY_AND_GUIDE).toMatch(/Se ti corregge .* accetta subito/s);
  });
  it('ciò che ha scritto nel profilo vale più di una lettura', () => {
    const p = buildElayraSystemPrompt({ personalNotes: 'nota fittizia' });
    expect(p).toMatch(/vale ciò che ha scritto lei/);
  });
});
