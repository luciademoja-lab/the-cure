import { ForgeRequirement, REQUIREMENT_HINT } from './forge';
import { COLLECTIVE_INGREDIENTS, forgeMissing, forgeOpen, ingredientName, INGREDIENT_KEYS, type IngredientKey } from './ingredients';
/**
 * La scoperta dell'app. All'inizio nel menu c'è solo il diario: Elayra presenta le altre pagine
 * una alla volta, e ognuna entra nel menu quando la persona la visita.
 */

export const PAGE_KEYS = ['journal', 'diary', 'daily-light', 'path', 'tarot', 'synchronicities', 'forge', 'collective', 'plans'] as const;
export type PageKey = (typeof PAGE_KEYS)[number];

/**
 * Chi apre le stanze. Le stanze non sono cancellate: finché non si aprono restano chiuse
 * (niente menu, niente proposta di Elayra, il server non risponde).
 * - L'essenziale c'è da subito: Elayra, il Diario, la Daily Light, il Percorso, i Piani.
 * - Forgia e Collettivo si aprono con gli ingredienti del Percorso conquistati nella vita vera.
 * - Tarocchi e Sincronicità sono per chi ha un lato esoterico: li apre Elayra quando lo riconosce.
 */
export type Access = { done: IngredientKey[]; esoteric: boolean; all?: boolean; /** Ha mostrato interesse per la storia dell'app: il libro è nel suo menu. */ lore?: boolean };
export type RoomRule = 'free' | 'forge' | 'collective' | 'esoteric';
export const PAGE_RULE: Record<PageKey, RoomRule> = {
  journal: 'free',
  diary: 'free',
  'daily-light': 'free',
  path: 'free',
  plans: 'free',
  synchronicities: 'esoteric',
  tarot: 'esoteric',
  collective: 'collective',
  forge: 'forge',
};

export const NO_ACCESS: Access = { done: [], esoteric: false };

export function levelAllows(page: PageKey, access: Access | undefined): boolean {
  const a = access ?? NO_ACCESS;
  if (a.all) return true;
  switch (PAGE_RULE[page]) {
    case 'free':
      return true;
    case 'esoteric':
      return a.esoteric;
    case 'collective':
      return a.done.length >= COLLECTIVE_INGREDIENTS;
    case 'forge':
      return forgeOpen(a.done);
  }
}
/** Il libro di Lumira (Lore) dentro l'app: per chi ha un lato esoterico. La pagina pubblica resta aperta a tutti. */
export const loreAllowed = (access: Access | undefined) => Boolean(access?.all || access?.esoteric || access?.lore);

export const isPageKey = (v: unknown): v is PageKey => typeof v === 'string' && (PAGE_KEYS as readonly string[]).includes(v);

/** Pagine di diario necessarie perché la Sincronicità abbia qualcosa da mostrare. */
export const SYNC_MIN_ENTRIES = 3;
/** Giorni di uso (anche non di fila) per il primo report. */
export const FIRST_REPORT_DAYS = 30;
/** Giorni di uso in un mese perché quel mese abbia il suo report. */
export const MONTH_REPORT_DAYS = 25;

export type DiscoveryFacts = {
  discovered: PageKey[];
  /** Cosa apre le stanze: ingredienti conquistati e lato esoterico. */
  access?: Access;
  /** L'impegno di oggi, se c'è, e l'ultimo impegno dei giorni scorsi ancora senza esito. */
  commitments?: { today: string | null; pending: { text: string; day: string } | null };
  journalEntries: number;
  hasTarotReading: boolean;
  activeDays: number;
  /** Rituali della Daily Light completati in tutto. */
  rituals?: number;
  /** Elayra ha riconosciuto un progetto e ha preparato l'invito alla Forgia. */
  forgeReady?: boolean;
  /** I capitoli di Specchio Quantico che la persona ha già letto. */
  bookRead?: string[];
  /** Un progetto che sta prendendo forma: per invitarla nella Forgia mancano ancora queste basi. */
  forming?: { topic: string; missing: ForgeRequirement[] } | null;
  /** Consenso ad aiutare Elayra a crescere: true/false se ha scelto, null se non ancora. */
  trainingConsent?: boolean | null;
  /** Quando Elayra l'ha chiesto l'ultima volta in chat. */
  consentAskedAt?: string | null;
  /** Quando Elayra ha fatto l'ultima domanda sull'esperienza con l'app. */
  feedbackAskedAt?: string | null;
  /** Com'è la giornata di oggi, nell'ora della persona: serve a dire sempre qual è il prossimo passo. */
  today?: {
    hour: number;
    morning: boolean;
    evening: boolean;
    tarot: boolean;
  };
};

/** Ogni quanti giorni, al massimo, Elayra fa una domanda sull'esperienza con l'app. */
export const FEEDBACK_ASK_EVERY_DAYS = 7;

/** Elayra può fare una domanda sull'esperienza: dopo qualche giorno d'uso, non più di una volta a settimana. */
export function feedbackToAsk(facts: Pick<DiscoveryFacts, 'feedbackAskedAt' | 'activeDays' | 'journalEntries'>, now = Date.now()) {
  if (facts.activeDays < 2 || facts.journalEntries < 1) return false;
  if (!facts.feedbackAskedAt) return true;
  return now - Date.parse(facts.feedbackAskedAt) > FEEDBACK_ASK_EVERY_DAYS * 86_400_000;
}

/** Dopo quanti giorni, se la persona non ha risposto, Elayra può chiederlo un'altra (ultima) volta. */
export const CONSENT_ASK_AGAIN_DAYS = 14;

export function consentToAsk(facts: Pick<DiscoveryFacts, 'trainingConsent' | 'consentAskedAt' | 'journalEntries'>, now = Date.now()) {
  if (facts.trainingConsent === true || facts.trainingConsent === false) return false;
  // Solo da quando c'è almeno una pagina di diario: non al primo incontro.
  if (facts.journalEntries < 1) return false;
  if (!facts.consentAskedAt) return true;
  return now - Date.parse(facts.consentAskedAt) > CONSENT_ASK_AGAIN_DAYS * 86_400_000;
}

/**
 * Le due pagine che non si aprono a richiesta: la Sincronicità senza abbastanza pagine sarebbe vuota,
 * la Forgia serve solo a chi sta costruendo qualcosa. Tutte le altre la persona può chiederle quando vuole.
 */
export function canOpen(page: PageKey, facts: Pick<DiscoveryFacts, 'journalEntries' | 'forgeReady' | 'access'>): boolean {
  if (!levelAllows(page, facts.access)) return false;
  if (page === 'synchronicities') return facts.journalEntries >= SYNC_MIN_ENTRIES;
  if (page === 'forge') return Boolean(facts.forgeReady);
  return true;
}

/**
 * Le pagine visibili nel menu: quelle visitate, più due che si aprono da sole:
 * il Diario con la prima pagina (dopo la mezzanotte della prima chat) e i Tarocchi con la prima lettura.
 */
export function visiblePages(
  facts: Pick<DiscoveryFacts, 'discovered' | 'hasTarotReading'> & { journalEntries?: number; access?: Access }
): PageKey[] {
  const set = new Set<PageKey>(['journal', ...facts.discovered]);
  if (facts.hasTarotReading) set.add('tarot');
  if ((facts.journalEntries ?? 0) > 0) set.add('diary');
  // Anche una stanza già visitata resta chiusa finché il livello non la apre.
  return PAGE_KEYS.filter((k) => set.has(k) && levelAllows(k, facts.access));
}

/** Le stanze ancora chiuse, con cosa le apre. */
export function lockedByLevel(access: Access | undefined): { page: PageKey; rule: RoomRule }[] {
  return PAGE_KEYS.filter((k) => !levelAllows(k, access)).map((page) => ({ page, rule: PAGE_RULE[page] }));
}

/** Ordina e ripulisce un elenco salvato nel database. */
export function cleanDiscovered(value: unknown): PageKey[] {
  const list = Array.isArray(value) ? value.filter(isPageKey) : [];
  return PAGE_KEYS.filter((k) => k === 'journal' || list.includes(k));
}


const LABEL: Record<PageKey, string> = {
  journal: 'Elayra (questa conversazione)',
  diary: 'Diario',
  'daily-light': 'Daily Light',
  path: 'Il Percorso',
  tarot: 'Tarocchi',
  synchronicities: 'Sincronicità',
  forge: 'La Forgia',
  collective: 'Collettivo',
  plans: 'Piani',
};

/**
 * Ciò che Elayra sa di dove si trova la persona nella scoperta dell'app.
 * Lo legge solo lei: decide se e quando proporre una pagina, una alla volta.
 */
export function discoveryContext(facts: DiscoveryFacts): string {
  const visible = visiblePages(facts);
  const closed = lockedByLevel(facts.access);
  const hidden = PAGE_KEYS.filter((k) => !visible.includes(k) && levelAllows(k, facts.access));
  const lines: string[] = [];
  const done = facts.access?.done ?? [];
  const todo = INGREDIENT_KEYS.filter((k) => !done.includes(k));
  lines.push(
    `IL SUO PERCORSO: ingredienti conquistati ${done.length} di 7${done.length ? ` (${done.map((k) => `${ingredientName(k, 'it')} [${k}]`).join(', ')})` : ''}. Ancora da conquistare: ${todo
      .map((k) => `${ingredientName(k, 'it')} [${k}]`)
      .join(', ') || 'nessuno, li ha tutti'}.`
  );
  if (!levelAllows('forge', facts.access)) {
    const m = forgeMissing(done);
    lines.push(
      `Per la Forgia le mancano: ${[...m.must.map((k) => ingredientName(k, 'it')), ...(m.more ? [`${m.more} ingrediente a scelta`] : [])].join(', ')}. Se ti chiede della Forgia, diglielo con semplicità: si apre con tre ingredienti conquistati nella vita vera, tra cui Obiettivi e Conoscenza di sé.`
    );
  }
  if (loreAllowed(facts.access)) lines.push('IL LIBRO di Lumira è già nel suo menu (Lore).');
  if (facts.access?.esoteric) {
    lines.push('LATO ESOTERICO: riconosciuto. Tarocchi, Sincronicità e il libro di Lumira (Lore) fanno parte del suo viaggio: puoi proporli quando servono, nel registro che le piace.');
  } else {
    lines.push(
      'LATO ESOTERICO: non ancora emerso. Non proporre Tarocchi, Sincronicità o il libro, e non usare un linguaggio spirituale o esoterico se non lo usa lei. Se però parla da sola di segni, energia, anima, tarocchi, sincronicità, universo, intuizioni: chiedile con curiosità che tipo di esperienza le piacerebbe vivere e, se conferma questo interesse, scrivi [[esoterico]] (non si vede) e da lì puoi proporle quelle stanze.'
    );
  }
  const c = facts.commitments;
  if (c?.pending) {
    lines.push(
      `IMPEGNO DA VERIFICARE: il ${c.pending.day} aveva scelto «${c.pending.text}». Appena il momento lo permette (non se sta male), chiedile con leggerezza com'è andata. Quando te lo dice, scrivi [[esito:fatto]] o [[esito:non fatto]] (non si vede). Se non l'ha fatto, nessun giudizio: cerca insieme a lei cosa l'ha fermata, è lì che c'è il lavoro.`
    );
  }
  if (c?.today) lines.push(`IMPEGNO DI OGGI già scelto: «${c.today}». Non proporne un altro oggi; puoi ricordarlo se serve.`);
  else lines.push('IMPEGNO DI OGGI: non ancora scelto. Vedi IL CICLO DI OGNI GIORNO.');
  if (closed.length) {
    lines.push(
      `STANZE ANCORA CHIUSE: ${closed
        .map((x) => `${LABEL[x.page]} [${x.page}] (${x.rule === 'esoteric' ? 'si apre se emerge il lato esoterico' : x.rule === 'forge' ? 'si apre con tre ingredienti' : `si apre con ${COLLECTIVE_INGREDIENTS} ingredienti`})`)
        .join(', ')}. Non proporle, non dare il loro pulsante e non descriverle come se fossero già lì.`
    );
  }
  lines.push(`Pagine che la persona ha già scoperto: ${visible.map((k) => `${LABEL[k]} [${k}]`).join(', ')}.`);
  if (hidden.length === 0) {
    lines.push('Ha già scoperto tutte le pagine: non serve proporne altre, a meno che non te lo chieda.');
  } else {
    lines.push(`Pagine che non ha ancora scoperto: ${hidden.map((k) => `${LABEL[k]} [${k}]`).join(', ')}.`);
  }
  lines.push(
    `Pagine di diario salvate: ${facts.journalEntries}. Rituali della Daily Light fatti: ${facts.rituals ?? 0}. Letture dei tarocchi ricevute: ${
      facts.hasTarotReading ? 'sì' : 'nessuna'
    }. Giorni in cui ha usato l'app: ${facts.activeDays}.`
  );
  lines.push(`Primo passo ancora da fare: ${nextGuideStep(facts, visible)}`);
  lines.push(`PROSSIMO PASSO (la risposta a "cosa faccio?", "cosa viene dopo?"): ${nextAction(facts, visible)}`);
  if (facts.bookRead?.length) lines.push(`Capitoli del libro già letti (non riproporli): ${facts.bookRead.join(', ')}.`);
  if (facts.forming?.missing.length) {
    lines.push(
      `PROGETTO CHE PRENDE FORMA: «${facts.forming.topic}». Per invitarla nella Forgia ti manca ancora: ` +
        facts.forming.missing.map((m) => REQUIREMENT_HINT[m]).join('; ') +
        '. Scoprilo con curiosità vera, solo quando il discorso ci arriva da sé: una cosa per volta, come chi è affascinata dal suo progetto, mai come un\'intervista o un modulo. Se oggi la persona sta male, non è il momento.'
    );
  }
  if (facts.trainingConsent === true) lines.push('Consenso a crescere: dato. Non chiederlo più.');
  else if (facts.trainingConsent === false) lines.push('Consenso a crescere: rifiutato. Non chiederlo più e non insistere.');
  else if (consentToAsk(facts)) {
    lines.push(
      'Consenso a crescere: NON ancora chiesto (o senza risposta da tempo). In questa conversazione, in un momento calmo e dopo averla ascoltata, puoi chiederlo una volta sola come spiegato in IL CONSENSO A CRESCERE. Mai se la persona sta male o è nel mezzo di qualcosa di importante: in quel caso rimanda.'
    );
  } else {
    lines.push('Consenso a crescere: l’hai già chiesto da poco. Non chiederlo di nuovo; se la persona ne parla, ricordale che può scegliere dal profilo.');
  }

  lines.push(
    feedbackToAsk(facts)
      ? "Domanda sull'app: puoi farla oggi, una sola, se arriva un momento calmo, dicendo apertamente che è per Lumira e serve a migliorare l'app (vedi ASCOLTARE COME VA CON L'APP)."
      : "Domanda sull'esperienza con l'app: non farla oggi. Se però la persona ti racconta da sola un problema, un desiderio o un apprezzamento sull'app, raccoglilo con [[nota]]."
  );

  const ready: string[] = [];
  if (!visible.includes('daily-light')) ready.push('daily-light: non al primo saluto; proponila dopo il primo passo concreto (vedi I PRIMI PASSI), se calza');
  if (visible.includes('daily-light') && !visible.includes('path')) ready.push('path: quando ha fatto almeno una pratica o salvato una pagina');
  if (!visible.includes('synchronicities') && levelAllows('synchronicities', facts.access)) {
    ready.push(
      facts.journalEntries >= SYNC_MIN_ENTRIES
        ? 'synchronicities: PRONTA, ci sono abbastanza pagine; puoi dire che inizi a notare dei ritorni e invitarla a guardare'
        : `synchronicities: NON ancora (servono ${SYNC_MIN_ENTRIES} pagine di diario); non proporla`
    );
  }
  if (!visible.includes('collective') && levelAllows('collective', facts.access) && facts.activeDays >= 3) ready.push('collective: quando parla delle persone che ha intorno o di condividere');
  if (!visible.includes('forge') && levelAllows('forge', facts.access)) ready.push('forge: solo se nelle sue parole c’è un progetto da costruire; altrimenti mai');
  if (!visible.includes('diary'))
    ready.push('diary: si apre da sola dopo la mezzanotte della prima conversazione; puoi dirlo, senza pulsante, a meno che non la chieda');
  if (!visible.includes('tarot') && levelAllows('tarot', facts.access)) ready.push('tarot: si apre da sola con la prima lettura, quando completa le due pratiche dello stesso giorno; puoi accennarlo, non serve il pulsante a meno che non la chieda');
  if (!visible.includes('plans')) ready.push('plans: solo se chiede dei piani o finisce le risposte del mese');
  if (ready.length) lines.push(`Quando ha senso proporle:\n- ${ready.join('\n- ')}`);
  if (hidden.length) {
    const onRequest = hidden.filter((k) => canOpen(k, facts));
    const locked = hidden.filter((k) => !canOpen(k, facts));
    lines.push(
      `Se la persona ti chiede di vedere o aprire una pagina, aprigliela subito con il suo pulsante, anche se non è il momento che avresti scelto tu. Si possono aprire a richiesta: ${
        onRequest.length ? onRequest.map((k) => `${LABEL[k]} [${k}]`).join(', ') : 'nessuna'
      }.` +
        (locked.length
          ? ` Non ancora pronte, quindi niente pulsante anche se la chiede: ${locked
              .map((k) => (k === 'forge' ? 'La Forgia (si apre quando nelle sue parole riconosci un progetto da costruire)' : `Sincronicità (servono almeno ${SYNC_MIN_ENTRIES} pagine di diario)`))
              .join(', ')}. Diglielo con dolcezza e spiega cosa serve.`
          : '')
    );
  }
  return lines.join('\n');
}

/** Il prossimo dei "primi passi" per chi arriva (vedi il prompt), o niente se li ha già fatti. */
export function nextGuideStep(facts: DiscoveryFacts, visible: PageKey[] = visiblePages(facts)): string {
  if (!visible.includes('daily-light')) return '1, presentare la Daily Light (dopo che ha risposto al saluto).';
  if (facts.journalEntries === 0) return '3, spiegare che a mezzanotte questa conversazione diventa da sola una pagina del Diario.';
  if (facts.hasTarotReading && levelAllows('tarot', facts.access) && facts.journalEntries <= 1) return '2, se non l’hai già detto: la pagina Tarocchi è comparsa nel menu.';
  return 'nessuno, i primi passi sono fatti: continua ad ascoltare.';
}

/**
 * La cosa concreta da fare adesso. Elayra la propone quando la persona chiede "cosa faccio?", "cosa viene dopo?",
 * "come si usa?": c'è sempre qualcosa, anche piccolo.
 */
export function nextAction(facts: DiscoveryFacts, visible: PageKey[] = visiblePages(facts)): string {
  const t = facts.today;
  const c = facts.commitments;
  if (!visible.includes('daily-light')) return 'presentare la Daily Light e darle il pulsante [[pagina:daily-light]].';
  if (c?.pending) return `chiederle com'è andata con l'impegno «${c.pending.text}».`;
  if (!t) return 'la Daily Light di oggi, se non l’ha ancora fatta [[pagina:daily-light]].';
  const evening = t.hour >= 17 || t.hour < 4;
  if (!c?.today && !evening) return "scegliere insieme l'impegno di oggi: una cosa piccola, concreta, che può fare entro stasera (vedi IL CICLO DI OGNI GIORNO).";
  if (!t.morning && !evening) return "l'intenzione del mattino nella Daily Light [[pagina:daily-light]]: prima di mandarla, aiutala a trovare le parole (non serve una frase bella, basta una cosa da portarsi dietro oggi).";
  const tarotOpen = levelAllows('tarot', facts.access);
  if (!t.evening && evening) return `la chiusura della giornata nella Daily Light [[pagina:daily-light]]: uno sguardo onesto su com'è andata${c?.today ? `, anche con l'impegno «${c.today}»` : ''}.${t.morning && tarotOpen ? ' Ha già fatto l’intenzione: completando anche la chiusura riceve la lettura di tre carte.' : ''}`;
  if (tarotOpen && t.morning && t.evening && !t.tarot) return 'la lettura di tre carte che ha ricevuto oggi, da guardare insieme [[pagina:tarot]].';
  if (!t.evening && t.morning) return 'stasera la chiusura della giornata. Intanto una cosa piccola: una meditazione di tre respiri, guidata da te qui in chat, una frase alla volta.';
  if (facts.journalEntries > 0) return 'guardare insieme il suo Percorso: quale dei sette ingredienti sente più fragile adesso [[pagina:path]].';
  return 'una meditazione breve guidata da te in chat: tre respiri lenti e una domanda su cosa sente adesso.';
}

/** I marcatori che Elayra può scrivere nella risposta: la pausa tra due messaggi e il pulsante di una pagina. */
export const PAUSE_MARK = '[[pausa]]';
export const pageMark = (k: PageKey) => `[[pagina:${k}]]`;

/** Toglie i marcatori, per i riassunti e per ciò che non è la chat (diario, Forgia). */
export function stripMarks(text: string): string {
  return text
    .replace(/\[\[\s*(?:pagina|page)\s*:[^\]]*\]\]/gi, '')
    .replace(/\[\[\s*(?:consenso|ascolto|nota|saluto|esoterico|libro)\s*\]\]/gi, '')
    .replace(/\[\[\s*(?:umore|nome|capitolo|chapter|traguardo|impegno|esito|gioco|proposta|scena)\s*:[^\]]*\]\]/gi, '')
    .replace(/\[\[\s*fine\s+scena\s*\]\]/gi, '')
    .replace(/\[\[pausa\]\]/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
