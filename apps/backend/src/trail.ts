/**
 * I passi nell'app: dove è andata la persona e cosa ha toccato da quando ha lasciato la chat.
 * Li tiene il browser solo per la sessione e arrivano con il messaggio successivo.
 * Qui diventano poche righe di contesto per Elayra: non si salvano da nessuna parte e non li vede nessuno.
 */
export type TrailStep = { kind: 'page' | 'tap'; what: string; ago: number };

const MAX_STEPS = 40;

const clean = (v: unknown) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f\u007f[\]{}<>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60)
    : '';

/** Tiene solo passi ben fatti, al massimo gli ultimi 40. Tutto il resto si scarta in silenzio. */
export function parseTrail(raw: unknown): TrailStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: TrailStep[] = [];
  for (const s of raw.slice(-MAX_STEPS)) {
    if (!s || typeof s !== 'object') continue;
    const kind = (s as { kind?: unknown }).kind;
    const what = clean((s as { what?: unknown }).what);
    const ago = Number((s as { ago?: unknown }).ago);
    if ((kind !== 'page' && kind !== 'tap') || !what || !Number.isFinite(ago) || ago < 0) continue;
    steps.push({ kind, what, ago: Math.min(Math.round(ago), 24 * 3600) });
  }
  return steps;
}

const when = (s: number) => (s < 60 ? 'adesso' : s < 3600 ? `${Math.round(s / 60)} min fa` : `${Math.round(s / 3600)} h fa`);

/** Le righe per Elayra, oppure niente se non ci sono passi. */
export function trailContext(steps: TrailStep[]): string {
  if (!steps.length) return '';
  const lines = steps.map((s) => `- ${when(s.ago)}: ${s.kind === 'page' ? `è andata su «${s.what}»` : `ha toccato «${s.what}»`}`);
  return [
    "COSA HA FATTO NELL'APP DA QUANDO HA LASCIATO LA CHAT (dal più vecchio; vale solo per questa sessione, non viene salvato e non lo vede nessun altro, nemmeno Lumira):",
    ...lines,
    '',
    "Usali come un'amica attenta che ha notato dove è andata, non come un controllo. Se qualcosa ti sembra curioso o strano (torna più volte nello stesso posto, apre una stanza e la chiude subito, tocca una cosa chiusa, gira a lungo senza fermarsi), puoi chiederle con gentilezza cosa cercava o cosa l'ha colpita: una domanda sola, aperta, dentro la risposta al suo messaggio.",
    "Non elencare mai i suoi passi e non citarli parola per parola. Se non c'è niente di notevole, oppure il suo messaggio parla d'altro o è un momento delicato, lasciali stare. Se ti chiede come lo sai, dille la verità: l'app ti racconta i passi di questa sessione e poi li dimentica.",
  ].join('\n');
}
