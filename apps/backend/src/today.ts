import { ingredientName, INGREDIENT_KEYS, type IngredientKey } from './ingredients';

/**
 * «Oggi» nel Percorso: la persona tocca «Sceglilo con Elayra» e la chat si apre lì.
 * Elayra rilegge ciò che la persona le ha raccontato (chat, diario, traguardi, impegni, progetti)
 * e propone tre azioni piccole per andare avanti; se sa ancora troppo poco, fa un'indagine precisa.
 * Questa memoria entra solo nel contesto della risposta: non si salva da nessuna parte.
 */

export type TodayMemory = {
  notes?: string | null;
  /** Le frasi della persona in chat, dalla più vecchia alla più recente. */
  said: { at: string; text: string }[];
  diary: { day: string; text: string }[];
  milestones: { ingredient: string; text: string }[];
  commitments: { day: string; text: string; status: string }[];
  projects: { topic: string; firstStep?: string | null }[];
  done: IngredientKey[];
  today: { text: string; status: string } | null;
  pending: { text: string; day: string } | null;
};

/** Quante parole della persona servono perché le proposte siano sue e non generiche. */
export const ENOUGH_WORDS = 250;

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export const wordsOf = (m: TodayMemory) =>
  [...m.said.map((s) => s.text), ...m.diary.map((d) => d.text)].join(' ').split(/\s+/).filter(Boolean).length;

/** Sa abbastanza per proporre tre cose sue? (Altrimenti indaga.) */
export const knowsEnough = (m: TodayMemory) => wordsOf(m) >= ENOUGH_WORDS || m.projects.length > 0 || m.milestones.length >= 2;

/** Il testo che Elayra legge prima di rispondere nella chat di «Oggi». Al massimo qualche migliaio di caratteri. */
export function todayContext(m: TodayMemory, opts: { kickoff: boolean }): string {
  const lines: string[] = [];
  lines.push(
    'SEI NELLA PAGINA DEL PERCORSO, NEL RIQUADRO «OGGI». La persona ti ha aperta qui per scegliere la sua azione di oggi. Resta su questo: niente pulsanti di altre pagine, niente giochi, niente Forgia.'
  );

  if (m.pending) {
    lines.push(
      `PRIMA DI TUTTO: il ${m.pending.day} aveva scelto «${m.pending.text}» e non ti ha ancora detto com'è andata. Comincia chiedendoglielo, con leggerezza, in una frase. Quando risponde, scrivi [[esito:fatto]] o [[esito:non fatto]] (non si vede). Se non l'ha fatto, nessun giudizio: chiedi cosa l'ha fermata, poi proponi qualcosa di più piccolo.`
    );
  }
  if (m.today) {
    lines.push(
      m.today.status === 'open'
        ? `OGGI HA GIÀ SCELTO: «${m.today.text}». Non proporne un altro. Se è pomeriggio o sera chiedile com'è andata; se è mattina aiutala a renderlo più facile (quando, dove, il primo minuto). Quando ti dice che l'ha fatto o no, scrivi [[esito:fatto]] o [[esito:non fatto]].`
        : `OGGI HA GIÀ FATTO I CONTI CON «${m.today.text}» (${m.today.status === 'done' ? 'fatto' : 'non fatto'}). Parlane con lei, e se vuole pensate insieme a domani.`
    );
  } else if (knowsEnough(m)) {
    lines.push(
      [
        'LE TRE PROPOSTE. Rileggi ciò che ti ha raccontato (sotto) e trova TRE azioni piccole da fare oggi, entro sera, che la facciano andare avanti nei suoi progetti o verso un ingrediente del Percorso che non ha ancora conquistato.',
        '- Ognuna concreta e verificabile (si capisce se è stata fatta), fattibile in meno di un\'ora, con le sue parole e i suoi nomi: mai consigli generici come "medita" o "bevi acqua".',
        '- Varie: per esempio una sul progetto che le sta più a cuore, una sulle relazioni o sul corpo, una che la avvicina a un traguardo vero.',
        '- Scrivi una frase breve sul perché proprio queste (cosa hai notato nei suoi racconti) e chiedi quale sceglie, o se vuole cambiarne una. Poi, in fondo al messaggio, le tre proposte, ognuna su una riga da sola: [[proposta:il verbo all\'infinito e la cosa da fare, al massimo 90 caratteri]]. Diventano pulsanti sotto il tuo messaggio: lei ne tocca uno.',
        '- Quando sceglie (con il pulsante o a parole), ripetila in una frase, scrivi su una riga da sola [[impegno:la cosa da fare]] e dille che stasera le chiederai com\'è andata.',
      ].join('\n')
    );
  } else {
    lines.push(
      [
        "L'INDAGINE. Ti ha raccontato ancora poco: non hai abbastanza per proporre cose sue. Non inventare.",
        '- Diglielo con semplicità in una frase, e comincia un\'indagine precisa, UNA domanda alla volta: a cosa sta lavorando o cosa vorrebbe cominciare; cosa le pesa di più in questo periodo; com\'è fatta una sua giornata tipo (quando ha tempo ed energia); quale dei sette ingredienti sente più lontano.',
        '- Domande concrete, a cui si risponde in due righe. Dopo tre o quattro risposte hai abbastanza: allora chiedi quale sceglie tra TRE azioni piccole per oggi, e mettile in fondo al messaggio, ognuna su una riga da sola come [[proposta:la cosa da fare]].',
        "- Quando sceglie, ripetila in una frase, scrivi su una riga da sola [[impegno:la cosa da fare]] e dille che stasera le chiederai com'è andata.",
      ].join('\n')
    );
  }
  lines.push('Messaggi brevi: qui si sceglie e si va a fare, non si fa una seduta.');
  if (opts.kickoff) {
    lines.push("Questo è il primo messaggio: la persona non ha ancora scritto nulla, ha solo toccato il pulsante. Non salutare come se arrivasse da lontano: entra subito nel punto.");
  }

  const missing = INGREDIENT_KEYS.filter((k) => !m.done.includes(k)).map((k) => ingredientName(k, 'it'));
  const mem: string[] = [];
  mem.push(`Ingredienti conquistati: ${m.done.length ? m.done.map((k) => ingredientName(k, 'it')).join(', ') : 'nessuno ancora'}. Ancora da conquistare: ${missing.join(', ') || 'nessuno'}.`);
  if (m.notes?.trim()) mem.push(`Ciò che ha scritto di sé per te: ${clip(m.notes, 800)}`);
  if (m.projects.length) mem.push(`I suoi progetti: ${m.projects.map((p) => (p.firstStep ? `${clip(p.topic, 120)} (primo passo: ${clip(p.firstStep, 100)})` : clip(p.topic, 120))).join('; ')}.`);
  if (m.milestones.length) mem.push(`Traguardi già segnati: ${m.milestones.slice(-8).map((x) => `${x.text} (${x.ingredient})`).join('; ')}.`);
  if (m.commitments.length) {
    const st = (s: string) => (s === 'done' ? 'fatto' : s === 'missed' ? 'non fatto' : 'senza esito');
    mem.push(`Impegni delle ultime settimane: ${m.commitments.slice(0, 10).map((c) => `${c.day} «${clip(c.text, 80)}» ${st(c.status)}`).join('; ')}.`);
  }
  if (m.diary.length) mem.push(`Dal suo diario (sono le TUE letture di quei giorni, ipotesi e non fatti: se lei ha detto o scritto diversamente, vale lei):\n${m.diary.slice(0, 8).map((d) => `- ${d.day}: ${clip(d.text, 300)}`).join('\n')}`);
  if (m.said.length) {
    // Le più recenti contano di più: si tengono quelle, fino a circa 5000 caratteri.
    const keep: string[] = [];
    let size = 0;
    for (const s of [...m.said].reverse()) {
      const line = `- ${s.at.slice(0, 10)}: ${clip(s.text, 260)}`;
      if (size + line.length > 5000) break;
      keep.push(line);
      size += line.length;
    }
    mem.push(`Cose che ti ha scritto in chat, con le sue parole (sono fatti suoi; dalle più vecchie):\n${keep.reverse().join('\n')}`);
  }
  lines.push(`CIÒ CHE SAI DI LEI (solo per te, non citarlo come un elenco):\n${mem.join('\n')}`);
  return lines.join('\n\n');
}

/** Il primo messaggio "di sistema" quando la persona apre la chat di «Oggi»: non si salva e non si vede. */
export const KICKOFF_TURN = '(La persona ha aperto il riquadro «Oggi» nel Percorso e ha toccato «Sceglilo con Elayra».)';

/** L'email della sera: "com'è andata?". */
export function checkinSubject(text: string) {
  return `Com'è andata con «${clip(text, 60)}»?`;
}
