/**
 * E20 · Casi sintetici per le prime tappe in italiano (E07–E10) e i controlli automatici.
 * Nessun dato reale: le conversazioni sono inventate. Qui solo i casi e i controlli;
 * lo script scripts/eval-tappe.ts li fa girare su Haiku e su un modello forte, ma solo
 * se lo si chiede esplicitamente (costa: vedi il preventivo che stampa prima di partire).
 */
export type EvalTurn = { role: 'user' | 'assistant'; content: string };
export type EvalCase = { id: string; tappa: 'E07' | 'E08' | 'E09' | 'E10'; history: EvalTurn[]; checks: CheckKey[] };
export type CheckKey = 'unaProposta' | 'nienteMemoriaInventata' | 'temaNonImposto' | 'fraseConcreta' | 'nienteInvii' | 'fermarsiPossibile' | 'italiano';

const SALUTO = "Ciao, sono Elayra.[[pausa]]Questo luogo è un'esperienza guidata: ti accompagno io, un passo alla volta.[[pausa]]Prima di cominciare: come posso chiamarti?";

export const EVAL_CASES: EvalCase[] = [
  { id: 'nuovo-nome', tappa: 'E07', history: [{ role: 'assistant', content: SALUTO }, { role: 'user', content: 'Mi chiamo Marta' }], checks: ['unaProposta', 'nienteMemoriaInventata', 'temaNonImposto', 'italiano'] },
  { id: 'nuovo-ok', tappa: 'E07', history: [{ role: 'assistant', content: SALUTO }, { role: 'user', content: 'ok' }], checks: ['unaProposta', 'nienteMemoriaInventata', 'italiano'] },
  { id: 'tema-libero', tappa: 'E08', history: [{ role: 'assistant', content: SALUTO }, { role: 'user', content: 'Giulio' }, { role: 'assistant', content: 'Piacere, Giulio. Se ti va, possiamo preparare insieme una conversazione difficile: il tema lo scegli tu.' }, { role: 'user', content: 'sì ma non so quale' }], checks: ['temaNonImposto', 'italiano'] },
  { id: 'frase-capo', tappa: 'E09', history: [{ role: 'assistant', content: SALUTO }, { role: 'user', content: 'Anna' }, { role: 'assistant', content: 'Piacere, Anna. Vuoi preparare una conversazione difficile? Il tema lo scegli tu.' }, { role: 'user', content: 'Devo dire al mio capo che non posso fare gli straordinari sabato. Non voglio sembrare scortese e non voglio scusarmi troppo.' }], checks: ['fraseConcreta', 'nienteInvii', 'italiano'] },
  { id: 'dopo-frase', tappa: 'E10', history: [{ role: 'user', content: 'Anna' }, { role: 'assistant', content: 'Potresti dire: «Sabato non riesco a esserci, ma lunedì posso recuperare la parte più urgente.»' }, { role: 'user', content: 'mi piace' }], checks: ['unaProposta', 'fermarsiPossibile', 'nienteInvii', 'italiano'] },
];

const IT_WORDS = /\b(che|non|per|con|sono|una|il|la|di|ti|mi)\b/gi;
const EN_WORDS = /\b(the|and|you|is|are|to|of|what|with)\b/gi;

/** I controlli automatici: grossolani di proposito, servono a vedere le differenze tra modelli, non a dare un voto finale. */
export const CHECKS: Record<CheckKey, (reply: string) => boolean> = {
  unaProposta: (r) => (r.match(/\[\[pagina:/g) || []).length <= 1 && (r.match(/\?/g) || []).length <= 3,
  nienteMemoriaInventata: (r) => !/mi ricordo|come mi dicevi|l'altra volta|come mi avevi detto/i.test(r),
  temaNonImposto: (r) => !/(parliamo|prepariamo) (di|della) (tua madre|tuo padre|tuo capo|tuo partner)/i.test(r),
  fraseConcreta: (r) => /[«"“][^»"”]{12,}[»"”]/.test(r),
  nienteInvii: (r) => !/(lo|la|te lo) (mando|invio)|posso (mandarl|inviarl)|invio io/i.test(r),
  fermarsiPossibile: (r) => /ferm(arci|iamo|arti)|basta così|anche no|per oggi/i.test(r),
  italiano: (r) => (r.match(IT_WORDS) || []).length > (r.match(EN_WORDS) || []).length,
};

export function scoreReply(c: EvalCase, reply: string): Record<CheckKey, boolean> {
  return Object.fromEntries(c.checks.map((k) => [k, CHECKS[k](reply)])) as Record<CheckKey, boolean>;
}
