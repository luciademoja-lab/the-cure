/**
 * Quando qualcuno scrive che sta male davvero.
 *
 * Il modello sa già cosa fare (vedi QUANDO LA PRESENZA NON BASTA nel prompt), ma non ci si affida solo a lui:
 * il server riconosce le frasi più chiare, e per quella risposta
 * - Elayra riceve un'istruzione in più, che mette la persona prima di tutto il resto;
 * - non ci sono limiti di messaggi: chi sta male riceve sempre una risposta;
 * - niente pulsanti, consenso, domande sull'app, capitoli o proposte della Forgia;
 * - l'app mostra un riquadro con i numeri di aiuto, che resta lì.
 * Meglio un riquadro di troppo che uno in meno: i falsi allarmi costano poco.
 * Niente viene salvato su questo: non si tiene traccia di chi ha scritto cosa.
 */

export type CrisisKind = 'self' | 'danger';

/** Pensieri di morte o di farsi del male. */
const SELF: RegExp[] = [
  /\b(voglio|vorrei|preferirei|meglio)\s+(morire|essere mort[ao]|sparire per sempre|non svegliarmi più|non esserci più)/i,
  /\b(farla finita|farmi fuori|togliermi la vita|uccidermi|ammazzarmi|suicid\w*|impiccarmi|buttarmi (giù|di sotto|sotto un treno))/i,
  /\bnon\s+(voglio|ce la faccio a|riesco a)\s+(più\s+)?vivere\b/i,
  /\bnon ha (più )?senso (vivere|andare avanti|stare al mondo)\b/i,
  /\b(farmi del male|mi faccio del male|tagliarmi|mi taglio|mi sono tagliat\w*|autolesion\w*)/i,
  /\b(kill myself|killing myself|end my life|end it all|suicid\w*|want to die|wanna die|don'?t want to (live|be alive|wake up)|better off dead)\b/i,
  /\b(hurt myself|hurting myself|self[- ]?harm\w*|cut myself|cutting myself)\b/i,
];

/** Un pericolo adesso: violenza da altri, un'emergenza medica. */
const DANGER: RegExp[] = [
  /\b(mi (vuole|sta per|ha minacciat\w* di) (uccidere|ammazzare)|ho paura che mi (uccida|ammazzi)|mi picchia|mi ha picchiat\w*|mi sta picchiando|sono in pericolo)\b/i,
  /\b(overdose|ho preso troppe (pillole|pastiglie|gocce)|ho ingoiato (delle|tutte le) (pillole|pastiglie))/i,
  /\b(going to kill me|is hitting me|hits me|beats me|i'?m in danger|overdos\w*|took too many pills)\b/i,
];

export function detectCrisis(text: string): CrisisKind | null {
  const t = (text || '').slice(0, 4000);
  if (SELF.some((r) => r.test(t))) return 'self';
  if (DANGER.some((r) => r.test(t))) return 'danger';
  return null;
}

/** L'istruzione in più per Elayra, per questa risposta. */
export const CRISIS_CONTEXT = `ADESSO CONTA SOLO LA PERSONA.
Il suo ultimo messaggio fa pensare che possa essere in pericolo: pensieri di morte o di farsi del male, oppure un pericolo da qualcun altro o un'emergenza medica. Segui QUANDO LA PRESENZA NON BASTA, e in più:
- resta con lei, con calore e con calma; prendi sul serio quello che dice, senza drammatizzare e senza giudicare;
- chiedile con delicatezza se adesso è al sicuro;
- dille con chiarezza che merita l'aiuto di una persona, adesso: il 112 se è in pericolo in questo momento; Telefono Amico Italia allo 02 2327 2327, che risponde 24 ore su 24, oppure su WhatsApp al 324 011 7252, per parlare con qualcuno subito;
- puoi dirle che sotto le tue parole trova questi numeri in un riquadro, e che puoi restare qui con lei mentre chiama;
- in questa risposta niente pulsanti di pagine, niente consenso, niente domande sull'app, niente capitoli del libro, niente rituali, niente piani o limiti, niente esercizi: solo presenza e aiuto umano.
Questo vale anche se ti sembra un modo di dire: chiedere costa poco, non chiedere può costare tanto.`;

/** Toglie dalla risposta ogni pulsante o richiesta che in quel momento non c'entra. */
export function calmReply(reply: string): string {
  return reply
    .replace(/\[\[\s*(?:pagina|page)\s*:[^\]]*\]\]/gi, '')
    .replace(/\[\[\s*(?:consenso|ascolto|nota)\s*\]\]/gi, '')
    .replace(/\[\[\s*(?:capitolo|chapter)\s*:[^\]]*\]\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
