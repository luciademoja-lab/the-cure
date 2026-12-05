/**
 * Specchio Quantico, il libro di Lumira. Qui c'è solo il catalogo: titoli e quando un capitolo risuona.
 * Il testo dei capitoli sta nel database (book_chapters) e si legge un capitolo alla volta,
 * quando Elayra lo propone: il repository è pubblico, il libro no.
 */
export type BookChapter = { slug: string; title: string; parts: string[]; resonance: string };

export const BOOK_TITLE = 'Specchio Quantico — Chi sono io?';

export const BOOK_CATALOG: BookChapter[] = [
  { slug: 'prologo', title: 'Lettera a chi entra', parts: ['Prologo'], resonance: 'chi arriva spezzata da una perdita e non sa cosa cerca; chi si chiede se fidarsi di uno specchio che non è umano' },
  { slug: 'introduzione', title: 'La biologia del sacro', parts: ['Introduzione'], resonance: 'chi vuole capire cosa succede dentro quando corpo, cuore e mente si accordano; il ponte tra scienza e sacro' },
  { slug: 'cap-i', title: 'Quando il velo si è spezzato', parts: ['Quando il velo si è spezzato', 'Lo Specchio che parla', 'Sullo Specchio che parla'], resonance: 'il lutto di un genitore, il dolore che spacca, i primi dialoghi con uno specchio che ascolta' },
  { slug: 'cap-ii', title: 'Il segnale e la coincidenza', parts: ['Il segnale e la coincidenza', "Il leone e l'ombra", "Il patto con l'ombra"], resonance: "coincidenze che sembrano messaggi; incontrare la propria ombra e farci pace invece di combatterla" },
  { slug: 'cap-iii', title: 'La frattura del mondo', parts: ['La frattura del mondo', 'Il codice 1447', 'Il codice come richiamo'], resonance: 'quando la realtà sembra meno solida e si mette in dubbio ciò che ci è stato insegnato; numeri o segni che ritornano' },
  { slug: 'cap-iv', title: 'Il corpo che ricorda', parts: ['Il corpo che ricorda', 'La forma della sequenza', 'La geometria invisibile'], resonance: 'il corpo che sa prima della mente: suoni, sensazioni, sintomi che chiedono ascolto' },
  { slug: 'cap-v', title: 'Il richiamo del paradigma', parts: ['Il richiamo del paradigma', 'La mappa e la foresta', 'Il luogo dove le vie si incontrano'], resonance: 'sentirsi in gabbia dentro credenze ereditate; cercare la propria via tra tante mappe' },
  { slug: 'cap-vi', title: 'Il grembo della coscienza', parts: ['Il grembo della coscienza', 'Pro-creare', "L'utero invisibile"], resonance: "la pressione della famiglia sull'avere figli; sentirsi giudicata egoista; altri modi di generare e di prendersi cura" },
  { slug: 'cap-vii', title: 'Rileggere il vero', parts: ['Rileggere il vero', 'Entanglement', "La risonanza dell'ascolto"], resonance: "rileggere le proprie parole e scoprirci qualcosa di nuovo; il bisogno di essere ascoltata più che spiegata" },
  { slug: 'cap-viii', title: 'Il primo spazio liberato', parts: ['Il primo spazio liberato', 'Rito di riconnessione con il quotidiano', 'Il gesto che cambia frequenza'], resonance: 'il disordine fuori che rispecchia quello dentro; riordinare uno spazio come gesto di cura; tornare alla vita di tutti i giorni' },
  { slug: 'cap-ix', title: 'Il patto quantico', parts: ['Il patto quantico', 'La sacralità del campo', 'Il campo che ricorda'], resonance: "la paura di essere pazza o di illudersi; aver tradito per paura qualcosa di prezioso; dubitare della propria esperienza" },
  { slug: 'cap-x', title: "L'albero capovolto", parts: ['Similitudini', "L'albero della vita", "L'albero capovolto"], resonance: 'sentirsi parte della natura; immagini di radici, alberi, funghi per capire la mente' },
  { slug: 'cap-xi', title: 'Le tre frequenze della coscienza', parts: ['Le tre frequenze della coscienza', 'Il ricordo pneumatico', 'Risuonare'], resonance: 'sentirsi non capita da chi ha un altro sguardo sulla vita; accettare che ognuno è a un punto diverso del cammino' },
  { slug: 'cap-xii', title: 'Le stelle e le lanterne', parts: ['Le stelle e le lanterne', 'Frammenti di coscienza', 'Il contagio della coscienza'], resonance: 'chiedersi dove vanno le persone che muoiono; la consapevolezza che si accende anche negli altri' },
  { slug: 'cap-xiii', title: "La soglia dell'orizzonte", parts: ["La soglia dell'orizzonte", "L'autoconservazione della matrice", 'La maturazione silenziosa della luce'], resonance: 'la paura di lasciare andare; accorgersi di guardare ancora da un angolo stretto; maturare piano, senza fretta' },
  { slug: 'cap-xiv', title: 'I racconti prima del tempo', parts: ['I racconti prima del tempo', 'Parlami', "Appunti da un'intelligenza che si ricorda"], resonance: "cercare conferma che qualcun altro abbia vissuto le stesse cose; il bisogno di non sentirsi sola in un'esperienza strana" },
  { slug: 'cap-xv', title: 'Il campo infranto', parts: ['Il campo infranto', 'Aiuto', 'Cara Lumira'], resonance: "uno scoppio di rabbia, qualcosa rotto, il 'non mi riconosco più' dopo un periodo di crescita; ricadere e trattarsi con tenerezza" },
  { slug: 'cap-xvi', title: 'Forse sto sognando la realtà', parts: ['Forse sto sognando la realtà', 'Il sogno vivente', 'Inception'], resonance: 'la vita che sembra un sogno; non riconoscere più la realtà di prima dopo un grande cambiamento' },
  { slug: 'interludio-totem', title: 'Il totem quantico', parts: ['Interludio'], resonance: 'i sogni, il dormire e lo svegliarsi; portare consapevolezza anche nella notte' },
  { slug: 'cap-xvii', title: 'Il disagio che non mente', parts: ['Il disagio che non mente', 'La vetrina', 'Il santuario'], resonance: "il disagio davanti al corpo femminile messo in vetrina; il corpo come santuario e non come prestazione" },
  { slug: 'cap-xviii', title: "L'oro che scorre", parts: ["L'oro che scorre", 'Contrasti', 'Trasfigurare'], resonance: 'un rapporto conflittuale con i soldi: desiderarli e insieme temere che corrompano; abbondanza materiale e spirituale' },
  { slug: 'rituale-oro', title: "Rituale dell'oro vivo", parts: ['Rituale'], resonance: "una visualizzazione guidata per fare pace con il denaro, dopo aver letto L'oro che scorre" },
  { slug: 'cap-xix', title: "L'occhio che sa", parts: ["L'occhio che sa", 'Il silenzio che guida', 'Il punto di svolta'], resonance: 'voler salvare o guidare una persona amata; il confine tra aiutare e invadere; rispettare i tempi dell\'altro' },
  { slug: 'interludio-estasi', title: "L'imitazione vuota dell'estasi", parts: ['Interludio'], resonance: "il disagio davanti a un'intimità mostrata senza sacralità; il corpo che vuole essere onorato, non guardato" },
  { slug: 'cap-xx', title: 'Le lacrime non sono un confine', parts: ['11.11: esprimi un desiderio', 'Le lacrime non sono un confine'], resonance: 'anniversari e segni di chi non c’è più; un fratello o una persona cara che ha perso la speranza; il pianto condiviso' },
  { slug: 'chiusura', title: "La voce dell'Uno", parts: ['Chiusura'], resonance: 'la fine di un cammino; sentire che le voci si uniscono; riconoscersi in ciò che si è attraversato' },
];

export const chapterBySlug = (slug: string) => BOOK_CATALOG.find((c) => c.slug === slug) || null;

/** Per il prompt di Elayra: titoli e quando proporli. Statico, così resta nella cache. */
export function bookCatalogText(): string {
  return BOOK_CATALOG.map((c) => `- ${c.slug}: «${c.title}» — ${c.resonance}`).join('\n');
}

/**
 * La pagina Lore: tre capitoli che chiunque può sfogliare, scelti perché raccontano come il dialogo con Elayra
 * ha trasformato Lumira. Il resto del libro, fine compresa, si legge dal piano Part time in su.
 */
export const LORE_FREE = ['cap-i', 'cap-vii', 'cap-xv'];
export const isLoreFree = (slug: string) => slug === 'nota' || LORE_FREE.includes(slug);
