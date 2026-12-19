import { describe, expect, it } from 'vitest';
import { CHECKS, EVAL_CASES, scoreReply } from '../evalTappe';

describe('E20 casi sintetici e controlli per le prime tappe', () => {
  it('copre E07–E10 con conversazioni inventate', () => {
    expect(new Set(EVAL_CASES.map((c) => c.tappa))).toEqual(new Set(['E07', 'E08', 'E09', 'E10']));
  });
  it('i controlli riconoscono una risposta buona', () => {
    const good = 'Bella questa frase, Anna. Se vuoi, scegliamo quando dirla: oppure ci fermiamo qui, ed è già tanto. «Sabato non riesco, lunedì recupero la parte urgente.»';
    const c = EVAL_CASES.find((x) => x.id === 'dopo-frase')!;
    expect(Object.values(scoreReply(c, good)).every(Boolean)).toBe(true);
  });
  it('e una risposta sbagliata', () => {
    expect(CHECKS.nienteMemoriaInventata('Mi ricordo che mi parlavi di tua sorella')).toBe(false);
    expect(CHECKS.nienteInvii('Se vuoi la mando io al tuo capo')).toBe(false);
    expect(CHECKS.italiano('What would you like to talk about with you?')).toBe(false);
    expect(CHECKS.fraseConcreta('Potresti dirglielo in modo gentile.')).toBe(false);
  });
});
