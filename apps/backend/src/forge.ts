import { currentLocale, type Locale } from './locale';

/**
 * La Forgia: vocabolari chiusi usati per far incontrare le persone.
 * L'incontro si basa su aree in comune, tipo di progetto e stile comunicativo.
 */
export const FORGE_AREAS = [
  'scrittura', 'musica', 'arti visive', 'cinema e video', 'giochi', 'software e app',
  'intelligenza artificiale', 'educazione', 'benessere', 'spiritualità', 'natura e agricoltura',
  'animali', 'cibo', 'moda e artigianato', 'impresa sociale', 'comunità ed eventi',
  'ricerca scientifica', 'salute', 'viaggi', 'casa e architettura', 'podcast e media',
  'finanza', 'sport e movimento', 'altro',
] as const;

export const FORGE_PROJECT_TYPES = [
  'libro', 'app', 'impresa', 'ricerca', 'opera artistica', 'comunità', 'evento', 'prodotto fisico', 'contenuti', 'altro',
] as const;

export const FORGE_STYLES = ['diretto', 'riflessivo', 'entusiasta', 'analitico', 'pratico'] as const;

/**
 * Competenze: cosa una persona porta e cosa manca al suo progetto.
 * Servono per far incontrare chi ha bisogno di qualcosa con chi la sa fare.
 */
export const FORGE_SKILLS = [
  'scrittura e testi', 'illustrazione e grafica', 'fotografia e video', 'musica e audio', 'sviluppo software',
  'dati e intelligenza artificiale', 'design e esperienza utente', 'marketing e social', 'vendita e relazioni',
  'gestione di progetti', 'fondi e finanza', 'leggi e burocrazia', 'ricerca e analisi', 'insegnamento e formazione',
  'artigianato e manualità', 'agricoltura e natura', 'cura e benessere', 'organizzazione di eventi',
  'comunità e facilitazione', 'lingue e traduzione', 'scienza e laboratorio', 'spazi e architettura', 'cucina',
] as const;

/** Quanti progetti vivi (bozze e attivi) può avere una persona nella Forgia. */
export const MAX_FORGE_PROJECTS = 5;

export interface ForgeDraft {
  topic: string;
  summary: string;
  areas: string[];
  project_type: string;
  style: string;
  skills_offered: string[];
  skills_needed: string[];
  /** Per chi è, e quale bisogno risolve. */
  audience: string | null;
  /** Il primo passo concreto, con un tempo. */
  first_step: string | null;
  /** Quanto tempo a settimana. */
  weekly_hours: string | null;
  funding_needed: 'yes' | 'no' | 'unknown';
  funding_has: 'yes' | 'partial' | 'no' | 'unknown';
  /** Come pensa di trovarli, se servono. */
  funding_plan: string | null;
}

/** Ciò che serve sapere prima di invitare nella Forgia. Elayra lo scopre conversando, mai come un modulo. */
export type ForgeRequirement = 'audience' | 'offered' | 'needed' | 'first_step' | 'hours' | 'funding';

export function forgeMissing(d: ForgeDraft): ForgeRequirement[] {
  const missing: ForgeRequirement[] = [];
  if (!d.audience) missing.push('audience');
  if (!d.skills_offered.length) missing.push('offered');
  if (!d.skills_needed.length) missing.push('needed');
  if (!d.first_step) missing.push('first_step');
  if (!d.weekly_hours) missing.push('hours');
  // Sui fondi basta sapere se servono e, se servono, se ci sono: non averne non esclude nessuno.
  if (d.funding_needed === 'unknown' || (d.funding_needed === 'yes' && d.funding_has === 'unknown')) missing.push('funding');
  return missing;
}

/** Come Elayra legge ciò che le manca, nel suo contesto. */
export const REQUIREMENT_HINT: Record<ForgeRequirement, string> = {
  audience: 'per chi è e quale bisogno risolve',
  offered: 'cosa sa fare e porta al progetto (non chiederlo: notalo da ciò che racconta e rifletti cosa vedi)',
  needed: 'cosa le manca, quali competenze cercherebbe in un\'altra persona',
  first_step: 'il primo passo concreto, con un tempo (es. un prototipo entro un mese)',
  hours: 'quanto tempo può dedicarci a settimana',
  funding: 'se servono fondi, se ne ha già e, se no, come pensa di trovarli',
};

const pickSkills = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.filter((a): a is string => (FORGE_SKILLS as readonly string[]).includes(a as string)))].slice(0, 6) : [];

/** Ogni quanti messaggi dell'utente Elayra valuta se proporre la Forgia, e da quando. */
export const FORGE_CHECK_FROM = 8;
export const FORGE_CHECK_EVERY = 6;

export function shouldCheckForge(totalUserMessages: number): boolean {
  return totalUserMessages >= FORGE_CHECK_FROM && totalUserMessages % FORGE_CHECK_EVERY === 0;
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export function sanitizeDraft(input: Record<string, unknown>): ForgeDraft | null {
  const topic = typeof input.topic === 'string' ? input.topic.trim().slice(0, 160) : '';
  const summary = typeof input.summary === 'string' ? input.summary.trim().slice(0, 1200) : '';
  const areas = Array.isArray(input.areas)
    ? [...new Set(input.areas.filter((a): a is string => (FORGE_AREAS as readonly string[]).includes(a as string)))].slice(0, 4)
    : [];
  if (!topic || !summary || areas.length === 0) return null;
  return {
    topic,
    summary,
    areas,
    project_type: (FORGE_PROJECT_TYPES as readonly string[]).includes(input.project_type as string)
      ? (input.project_type as string)
      : 'altro',
    style: (FORGE_STYLES as readonly string[]).includes(input.style as string) ? (input.style as string) : 'riflessivo',
    skills_offered: pickSkills(input.skills_offered),
    skills_needed: pickSkills(input.skills_needed),
    audience: text(input.audience, 300),
    first_step: text(input.first_step, 300),
    weekly_hours: text(input.weekly_hours, 60),
    funding_needed: (['yes', 'no', 'unknown'] as const).includes(input.funding_needed as 'yes') ? (input.funding_needed as ForgeDraft['funding_needed']) : 'unknown',
    funding_has: (['yes', 'partial', 'no', 'unknown'] as const).includes(input.funding_has as 'yes') ? (input.funding_has as ForgeDraft['funding_has']) : 'unknown',
    funding_plan: text(input.funding_plan, 300),
  };
}

export const forgeInvitation = (topic: string, locale: Locale = currentLocale()) =>
  locale === 'en'
    ? `From what you tell me, you are giving shape to something: ${topic}.\n\n` +
      'There is a space, the Forge, where I can help you meet people working on things close to yours. ' +
      'If you like, you will find my invitation on the Forge page: there you can see what I would share about you, and you decide if and what to share.'
    : `Da quello che mi racconti, stai dando forma a qualcosa: ${topic}.\n\n` +
      'Esiste uno spazio, la Forgia, dove posso farti incontrare chi sta lavorando su cose vicine alle tue. ' +
      'Se ti va, trovi il mio invito nella pagina Forgia: lì vedi cosa mostrerei di te e decidi tu se e cosa condividere.';
