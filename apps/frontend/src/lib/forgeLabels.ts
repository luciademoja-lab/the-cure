/** Le aree della Forgia sono salvate in italiano (servono per gli incontri): qui solo le etichette inglesi. */
const AREA_EN: Record<string, string> = {
  scrittura: 'writing',
  musica: 'music',
  'arti visive': 'visual arts',
  'cinema e video': 'film and video',
  giochi: 'games',
  'software e app': 'software and apps',
  'intelligenza artificiale': 'artificial intelligence',
  educazione: 'education',
  benessere: 'wellbeing',
  spiritualità: 'spirituality',
  'natura e agricoltura': 'nature and farming',
  animali: 'animals',
  cibo: 'food',
  'moda e artigianato': 'fashion and crafts',
  'impresa sociale': 'social enterprise',
  'comunità ed eventi': 'community and events',
  'ricerca scientifica': 'scientific research',
  salute: 'health',
  viaggi: 'travel',
  'casa e architettura': 'home and architecture',
  'podcast e media': 'podcasts and media',
  finanza: 'finance',
  'sport e movimento': 'sport and movement',
  altro: 'other',
};

export const areaLabel = (locale: string, area: string) => (locale === 'it' ? area : AREA_EN[area] || area);

/** Le competenze sono salvate in italiano (servono per gli incontri): qui le etichette inglesi. */
const SKILL_EN: Record<string, string> = {
  'scrittura e testi': 'writing and copy',
  'illustrazione e grafica': 'illustration and graphics',
  'fotografia e video': 'photo and video',
  'musica e audio': 'music and audio',
  'sviluppo software': 'software development',
  'dati e intelligenza artificiale': 'data and AI',
  'design e esperienza utente': 'design and UX',
  'marketing e social': 'marketing and social media',
  'vendita e relazioni': 'sales and relationships',
  'gestione di progetti': 'project management',
  'fondi e finanza': 'funding and finance',
  'leggi e burocrazia': 'law and paperwork',
  'ricerca e analisi': 'research and analysis',
  'insegnamento e formazione': 'teaching and training',
  'artigianato e manualità': 'crafts and making',
  'agricoltura e natura': 'farming and nature',
  'cura e benessere': 'care and wellbeing',
  'organizzazione di eventi': 'event organising',
  'comunità e facilitazione': 'community and facilitation',
  'lingue e traduzione': 'languages and translation',
  'scienza e laboratorio': 'science and lab work',
  'spazi e architettura': 'spaces and architecture',
  cucina: 'cooking',
};

export const skillLabel = (locale: string, skill: string) => (locale === 'it' ? skill : SKILL_EN[skill] || skill);
