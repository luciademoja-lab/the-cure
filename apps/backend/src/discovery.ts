import { ForgeRequirement, REQUIREMENT_HINT } from './forge';
/**
 * La scoperta dell'app. All'inizio nel menu c'è solo il diario: Elayra presenta le altre pagine
 * una alla volta, e ognuna entra nel menu quando la persona la visita.
 */

export const PAGE_KEYS = ['journal', 'diary', 'daily-light', 'path', 'tarot', 'synchronicities', 'forge', 'collective', 'plans'] as const;
export type PageKey = (typeof PAGE_KEYS)[number];

/**
 * Il livello del Percorso da cui ogni stanza si apre. Le stanze non sono cancellate: finché la persona
 * non arriva al livello restano chiuse (niente menu, niente proposta di Elayra, il server non risponde).
 * All'inizio c'è l'essenziale: Elayra, il Diario, la Daily Light, il Percorso e i Piani.
 */
export const PAGE_LEVEL: Record<PageKey, number> = {
  journal: 1,
  diary: 1,
  'daily-light': 1,
  path: 1,
  plans: 1,
  // Le Sincronicità guardano dentro le proprie pagine: arrivano con Il Cerchio.
  synchronicities: 3,
  // Il Collettivo (le costellazioni) quando ci si conosce già un po': Lo Specchio.
  collective: 4,
  // I Tarocchi danno risposte da fuori: solo quando la persona ha già imparato a cercarle dentro, La Fiamma.
  tarot: 6,
  // La Forgia è l'ultimo livello e ha il suo nome.
  forge: 7,
};
/** La pagina Lore (il libro) non è nel menu della scoperta ma si apre anche lei con un livello: L'Ascolto. */
export const LORE_LEVEL = 2;

export const levelAllows = (page: PageKey, level: number | undefined) => (level ?? 1) >= PAGE_LEVEL[page];

export const isPageKey = (v: unknown): v is PageKey => typeof v === 'string' && (PAGE_KEYS as readonly string[]).includes(v);

/** Pagine di diario necessarie perché la Sincronicità abbia qualcosa da mostrare. */
export const SYNC_MIN_ENTRIES = 3;
/** Giorni di uso (anche non di fila) per il primo report. */
export const FIRST_REPORT_DAYS = 30;
/** Giorni di uso in un mese perché quel mese abbia il suo report. */
export const MONTH_REPORT_DAYS = 25;

export type DiscoveryFacts = {
  discovered: PageKey[];
  /** Il livello del Percorso raggiunto (1 se non si sa). */
  level?: number;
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
    lightPoints: number;
    nextLevelAt: number | null;
    /** Un livello già aperto la cui domanda aspetta ancora risposta. */
    openQuestion: string | null;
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
export function canOpen(page: PageKey, facts: Pick<DiscoveryFacts, 'journalEntries' | 'forgeReady' | 'level'>): boolean {
  if (!levelAllows(page, facts.level)) return false;
  if (page === 'synchronicities') return facts.journalEntries >= SYNC_MIN_ENTRIES;
  if (page === 'forge') return Boolean(facts.forgeReady);
  return true;
}

/**
 * Le pagine visibili nel menu: quelle visitate, più due che si aprono da sole:
 * il Diario con la prima pagina (dopo la mezzanotte della prima chat) e i Tarocchi con la prima lettura.
 */
export function visiblePages(
  facts: Pick<DiscoveryFacts, 'discovered' | 'hasTarotReading'> & { journalEntries?: number; level?: number }
): PageKey[] {
  const set = new Set<PageKey>(['journal', ...facts.discovered]);
  if (facts.hasTarotReading) set.add('tarot');
  if ((facts.journalEntries ?? 0) > 0) set.add('diary');
  // Anche una stanza già visitata resta chiusa finché il livello non la apre.
  return PAGE_KEYS.filter((k) => set.has(k) && levelAllows(k, facts.level));
}

/** Le stanze ancora chiuse dal livello, con il livello che le apre. */
export function lockedByLevel(level: number | undefined): { page: PageKey; level: number }[] {
  return PAGE_KEYS.filter((k) => !levelAllows(k, level)).map((page) => ({ page, level: PAGE_LEVEL[page] }));
}

/** Ordina e ripulisce un elenco salvato nel database. */
export function cleanDiscovered(value: unknown): PageKey[] {
  const list = Array.isArray(value) ? value.filter(isPageKey) : [];
  return PAGE_KEYS.filter((k) => k === 'journal' || list.includes(k));
}

/** I nomi dei livelli, per dire a che punto si apre una stanza. */
const LEVEL_NAME: Record<number, string> = { 1: 'Il Punto', 2: "L'Ascolto", 3: 'Il Cerchio', 4: 'Lo Specchio', 5: 'La Soglia', 6: 'La Fiamma', 7: 'La Forgia' };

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
  const closed = lockedByLevel(facts.level);
  const hidden = PAGE_KEYS.filter((k) => !visible.includes(k) && levelAllows(k, facts.level));
  const lines: string[] = [];
  lines.push(`Livello del Percorso raggiunto: ${facts.level ?? 1}.`);
  if (closed.length) {
    lines.push(
      `STANZE ANCORA CHIUSE DAL LIVELLO (esistono, ma si aprono più avanti nel Percorso): ${closed
        .map((c) => `${LABEL[c.page]} [${c.page}] dal livello ${c.level} (${LEVEL_NAME[c.level]})`)
        .join(', ')}. Non proporle, non dare il loro pulsante e non descriverle come se fossero già lì. Se la persona le chiede, dille con semplicità che si aprono a quel livello del Percorso, con i punti luce del diario e della Daily Light.`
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
  if (!visible.includes('daily-light')) ready.push('daily-light: è la prima da proporre, appena la persona risponde al saluto');
  if (visible.includes('daily-light') && !visible.includes('path')) ready.push('path: quando ha fatto almeno una pratica o salvato una pagina');
  if (!visible.includes('synchronicities') && levelAllows('synchronicities', facts.level)) {
    ready.push(
      facts.journalEntries >= SYNC_MIN_ENTRIES
        ? 'synchronicities: PRONTA, ci sono abbastanza pagine; puoi dire che inizi a notare dei ritorni e invitarla a guardare'
        : `synchronicities: NON ancora (servono ${SYNC_MIN_ENTRIES} pagine di diario); non proporla`
    );
  }
  if (!visible.includes('collective') && levelAllows('collective', facts.level) && facts.activeDays >= 3) ready.push('collective: quando parla delle persone che ha intorno o di condividere');
  if (!visible.includes('forge') && levelAllows('forge', facts.level)) ready.push('forge: solo se nelle sue parole c’è un progetto da costruire; altrimenti mai');
  if (!visible.includes('diary'))
    ready.push('diary: si apre da sola dopo la mezzanotte della prima conversazione; puoi dirlo, senza pulsante, a meno che non la chieda');
  if (!visible.includes('tarot') && levelAllows('tarot', facts.level)) ready.push('tarot: si apre da sola con la prima lettura, quando completa le due pratiche dello stesso giorno; puoi accennarlo, non serve il pulsante a meno che non la chieda');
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
  if (facts.hasTarotReading && levelAllows('tarot', facts.level) && facts.journalEntries <= 1) return '2, se non l’hai già detto: la pagina Tarocchi è comparsa nel menu.';
  return 'nessuno, i primi passi sono fatti: continua ad ascoltare.';
}

/**
 * La cosa concreta da fare adesso. Elayra la propone quando la persona chiede "cosa faccio?", "cosa viene dopo?",
 * "come si usa?": c'è sempre qualcosa, anche piccolo.
 */
export function nextAction(facts: DiscoveryFacts, visible: PageKey[] = visiblePages(facts)): string {
  const t = facts.today;
  if (!visible.includes('daily-light')) return 'presentare la Daily Light e darle il pulsante [[pagina:daily-light]].';
  if (!t) return 'la Daily Light di oggi, se non l’ha ancora fatta [[pagina:daily-light]].';
  const evening = t.hour >= 17 || t.hour < 4;
  const points = t.nextLevelAt !== null ? ` Le mancano ${Math.max(0, t.nextLevelAt - t.lightPoints)} punti luce al prossimo livello.` : '';
  if (!t.morning && !evening) return `l'intenzione del mattino nella Daily Light [[pagina:daily-light]]: prima di mandarla, aiutala a trovare le parole (non serve una frase bella, basta una cosa da portarsi dietro oggi).${points}`;
  const tarotOpen = levelAllows('tarot', facts.level);
  if (!t.evening && evening) return `la chiusura della giornata nella Daily Light [[pagina:daily-light]]: uno sguardo onesto su com'è andata.${t.morning && tarotOpen ? ' Ha già fatto l’intenzione: completando anche la chiusura riceve la lettura di tre carte.' : ''}${points}`;
  if (tarotOpen && t.morning && t.evening && !t.tarot) return 'la lettura di tre carte che ha ricevuto oggi, da guardare insieme [[pagina:tarot]].';
  if (t.openQuestion) return `la domanda del Percorso che aspetta la sua risposta ("${t.openQuestion}") [[pagina:path]].`;
  if (!t.evening && t.morning) return `stasera la chiusura della giornata. Intanto una cosa piccola: una meditazione di tre respiri, guidata da te qui in chat, una frase alla volta.${points}`;
  if (facts.journalEntries > 0) return 'rileggere una pagina del Diario come se fosse di un’altra persona, e dirti cosa nota [[pagina:diary]]. Oppure una meditazione breve guidata da te in chat.';
  return 'una meditazione breve guidata da te in chat: tre respiri lenti e una domanda su cosa sente adesso.';
}

/** I marcatori che Elayra può scrivere nella risposta: la pausa tra due messaggi e il pulsante di una pagina. */
export const PAUSE_MARK = '[[pausa]]';
export const pageMark = (k: PageKey) => `[[pagina:${k}]]`;

/** Toglie i marcatori, per i riassunti e per ciò che non è la chat (diario, Forgia). */
export function stripMarks(text: string): string {
  return text
    .replace(/\[\[\s*(?:pagina|page)\s*:[^\]]*\]\]/gi, '')
    .replace(/\[\[\s*(?:consenso|ascolto|nota|saluto)\s*\]\]/gi, '')
    .replace(/\[\[\s*(?:umore|nome|capitolo|chapter)\s*:[^\]]*\]\]/gi, '')
    .replace(/\[\[pausa\]\]/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
