/**
 * Il tempo nella conversazione con Elayra.
 * La cronologia mescola giorni diversi: senza date Elayra può scambiare una serata di quattro giorni fa per "stasera".
 * Ogni messaggio della persona porta quindi all'inizio, tra parentesi quadre, quando è stato scritto (nell'ora della persona),
 * e il messaggio nuovo dice che ore sono adesso e quanto tempo è passato dall'ultima volta.
 * Le date dei messaggi passati non cambiano mai: la parte già letta della conversazione resta nella cache dei prompt.
 */

const fmt = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('it-IT', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);

const dayKey = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

/** Giorni di calendario (nell'ora della persona) tra due momenti. */
export function calendarDaysBetween(from: Date, to: Date, timeZone: string): number {
  const a = Date.parse(dayKey(from, timeZone));
  const b = Date.parse(dayKey(to, timeZone));
  return Math.round((b - a) / 86_400_000);
}

export function stampPast(content: string, at: string | Date, timeZone: string): string {
  return `[${fmt(new Date(at), timeZone)}] ${content}`;
}

export function stampNow(content: string, now: Date, timeZone: string, lastAt?: string | Date | null): string {
  let note = `adesso è ${fmt(now, timeZone)}`;
  if (lastAt) {
    const last = new Date(lastAt);
    const days = calendarDaysBetween(last, now, timeZone);
    const hours = (now.getTime() - last.getTime()) / 3_600_000;
    if (days >= 1) {
      const ago = days === 1 ? 'ieri' : `${days} giorni fa`;
      note += `; l'ultima volta che avete parlato è stata ${fmt(last, timeZone)} (${ago})`;
    } else if (hours >= 3) {
      note += `; avevate già parlato oggi, ${Math.floor(hours)} ore fa`;
    }
  }
  return `[${note}] ${content}`;
}

/** Toglie l'indicazione del tempo se Elayra, per errore, la riscrive nella risposta. */
export function stripStamp(text: string): string {
  return text.replace(/^\s*\[(?:adesso è |lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)[^\]]*\]\s*/i, '');
}
