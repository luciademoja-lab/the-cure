import { describe, expect, it } from 'vitest';
import { sleepsOnMove } from '../components/fairy/FairyLayer';

describe('E13 cambiare pagina senza perdere la chat', () => {
  it('cambiando pagina la fata torna a dormire', () => {
    expect(sleepsOnMove(true, false)).toBe(true);
  });
  it('ma non mentre Elayra sta ancora rispondendo', () => {
    expect(sleepsOnMove(true, true)).toBe(false);
  });
  it('restando sulla stessa pagina non succede niente', () => {
    expect(sleepsOnMove(false, false)).toBe(false);
  });
});
