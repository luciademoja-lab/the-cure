import { currentLocale, type Locale } from './locale';

/**
 * Il Percorso: i sette ingredienti del successo di Brian Tracy (Maximum Achievement).
 * Un ingrediente si conquista con un traguardo vero, nella vita: Elayra lo riconosce in chat
 * e la persona lo conferma. Ogni ingrediente conquistato è un livello in più.
 */
export const INGREDIENT_KEYS = ['pace', 'salute', 'relazioni', 'liberta', 'obiettivi', 'conoscenza', 'realizzazione'] as const;
export type IngredientKey = (typeof INGREDIENT_KEYS)[number];

export const isIngredient = (v: unknown): v is IngredientKey => typeof v === 'string' && (INGREDIENT_KEYS as readonly string[]).includes(v);

type Ingredient = {
  key: IngredientKey;
  name: string;
  nameEn: string;
  /** La domanda di Tracy per guardarci dentro. */
  question: string;
  questionEn: string;
  /** Per Elayra: quando la persona soffre su questo ingrediente, e cosa conta come traguardo vero. */
  signs: string;
  milestone: string;
};

export const INGREDIENTS: Ingredient[] = [
  {
    key: 'pace',
    name: 'Pace interiore',
    nameEn: 'Peace of mind',
    question: 'Cosa ti toglie la pace, e cosa potresti lasciar andare?',
    questionEn: 'What takes your peace away, and what could you let go of?',
    signs: 'ansia, rimuginare, sensi di colpa, rabbia trattenuta, paura, non riesce a dormire, vive nel passato o nel futuro',
    milestone: 'ha chiuso una questione che la tormentava (ha perdonato, chiesto scusa, detto di no, lasciato andare), oppure ha ritrovato calma in una situazione che prima la travolgeva',
  },
  {
    key: 'salute',
    name: 'Salute ed energia',
    nameEn: 'Health and energy',
    question: 'Come tratti il corpo che ti porta in giro ogni giorno?',
    questionEn: 'How do you treat the body that carries you every day?',
    signs: 'stanchezza, trascura sonno, cibo o movimento, si sente senza forze, vive di corsa',
    milestone: 'ha cambiato davvero un’abitudine del corpo e l’ha tenuta (sonno, movimento, cibo, una visita rimandata da tempo)',
  },
  {
    key: 'relazioni',
    name: 'Relazioni d’amore',
    nameEn: 'Loving relationships',
    question: 'Con chi ti senti davvero te stessa, e a chi non l’hai ancora detto?',
    questionEn: 'Who do you feel truly yourself with, and have you told them?',
    signs: 'solitudine, conflitti, sentirsi non vista, relazioni che fanno male, difficoltà a chiedere',
    milestone: 'ha fatto un passo vero in una relazione: un chiarimento, una riconciliazione, un confine detto con amore, una persona nuova lasciata entrare',
  },
  {
    key: 'liberta',
    name: 'Libertà economica',
    nameEn: 'Financial freedom',
    question: 'Quanto pesano i soldi sulle tue scelte, e cosa puoi fare questa settimana?',
    questionEn: 'How much does money weigh on your choices, and what can you do this week?',
    signs: 'preoccupazioni economiche, debiti, lavoro che non ama solo per soldi, non sa dove vanno i suoi soldi',
    milestone: 'ha fatto un passo concreto sui soldi: un piano, un debito ridotto, un risparmio iniziato, un aumento chiesto, un’entrata nuova',
  },
  {
    key: 'obiettivi',
    name: 'Obiettivi e ideali degni',
    nameEn: 'Worthy goals and ideals',
    question: 'Cosa vuoi davvero, scritto in una frase, con una data?',
    questionEn: 'What do you really want, written in one sentence, with a date?',
    signs: 'si sente persa, senza direzione, fallita, procrastina, vive per gli obiettivi degli altri',
    milestone: 'ha scritto un obiettivo chiaro con un primo passo e l’ha fatto davvero, oppure ha raggiunto un obiettivo che si era data',
  },
  {
    key: 'conoscenza',
    name: 'Conoscenza di sé',
    nameEn: 'Self-knowledge',
    question: 'Perché fai quello che fai? Cosa ti muove davvero?',
    questionEn: 'Why do you do what you do? What really moves you?',
    signs: 'ripete gli stessi schemi, reagisce senza capire perché, non sa cosa vuole, si giudica',
    milestone: 'ha riconosciuto uno schema suo e ha agito diversamente la volta dopo, oppure ha capito con chiarezza un proprio valore o una propria ferita e ne ha fatto qualcosa',
  },
  {
    key: 'realizzazione',
    name: 'Realizzazione personale',
    nameEn: 'Personal fulfilment',
    question: 'Cosa ti fa sentire che stai diventando chi puoi essere?',
    questionEn: 'What makes you feel you are becoming who you can be?',
    signs: 'si sente sprecata, talento non usato, vita “piatta”, sogno messo da parte',
    milestone: 'ha fatto qualcosa che esprime il suo talento o il suo sogno nel mondo reale: ha creato, mostrato, insegnato, iniziato qualcosa di suo',
  },
];

export const ingredientName = (k: IngredientKey, locale: Locale = currentLocale()) => {
  const i = INGREDIENTS.find((x) => x.key === k)!;
  return locale === 'en' ? i.nameEn : i.name;
};

/**
 * La Forgia si apre con tre ingredienti conquistati: obiettivi e conoscenza di sé sono obbligatori
 * (servono per costruire con altri), il terzo è libero. Si cambia qui.
 */
export const FORGE_INGREDIENTS = { count: 3, must: ['obiettivi', 'conoscenza'] as IngredientKey[] };
/** Il Collettivo (il cielo condiviso) si apre con due ingredienti conquistati. */
export const COLLECTIVE_INGREDIENTS = 2;

export function forgeMissing(done: IngredientKey[]): { must: IngredientKey[]; more: number } {
  const must = FORGE_INGREDIENTS.must.filter((k) => !done.includes(k));
  return { must, more: Math.max(0, FORGE_INGREDIENTS.count - done.length - must.length) };
}
export const forgeOpen = (done: IngredientKey[]) => {
  const m = forgeMissing(done);
  return m.must.length === 0 && m.more === 0;
};

export function buildPath(done: IngredientKey[], milestones: { ingredient: string; text: string; created_at: string }[], locale: Locale = currentLocale()) {
  return INGREDIENTS.map((i) => {
    const mine = milestones.filter((m) => m.ingredient === i.key).sort((a, b) => a.created_at.localeCompare(b.created_at));
    return {
      key: i.key,
      name: locale === 'en' ? i.nameEn : i.name,
      question: locale === 'en' ? i.questionEn : i.question,
      done: done.includes(i.key),
      milestones: mine.map((m) => ({ text: m.text, at: m.created_at })),
    };
  });
}

/** Per Elayra: i sette ingredienti, con i segni e i traguardi veri. */
export const INGREDIENTS_GUIDE = INGREDIENTS.map(
  (i) => `- ${i.name} [${i.key}]: segni che soffre: ${i.signs}. Traguardo vero: ${i.milestone}. Domanda di Tracy: "${i.question}"`
).join('\n');
