/**
 * La conversazione di chi visita senza account: vive solo in questo browser.
 * Al primo ingresso con l'account entra nella chat, così Elayra se la ricorda.
 */
import { translateIn } from '../i18n/I18nProvider';
import type { Locale } from '../i18n/translations';

export const GUEST_STORE = 'elayra-guest-v1';
export type GuestTurn = { role: 'user' | 'assistant'; content: string };

export function readGuestTurns(): GuestTurn[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(GUEST_STORE) || '[]');
    return Array.isArray(raw)
      ? raw.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string')
      : [];
  } catch {
    return [];
  }
}

export function forgetGuestTurns() {
  try {
    window.localStorage.removeItem(GUEST_STORE);
  } catch {
    /* ignora */
  }
}

const WORDS: Record<Locale, Set<string>> = {
  it: new Set('che non di il la le lo gli una un per con sono sei mi ti si ho hai ma anche come cosa questo questa perché più è della del nel alla oggi'.split(' ')),
  en: new Set('the and you is are to of in it that this what with for not but have my your i me am was do how today'.split(' ')),
};

/** In che lingua si è parlato da ospite: conta le parole più comuni di italiano e inglese. */
export function guessTurnsLocale(turns: GuestTurn[]): Locale | null {
  const score: Record<Locale, number> = { it: 0, en: 0 };
  for (const t of turns) {
    for (const w of t.content.toLowerCase().split(/[^a-zà-ÿ']+/)) {
      if (WORDS.it.has(w)) score.it += 1;
      if (WORDS.en.has(w)) score.en += 1;
    }
  }
  if (score.it === score.en) return null;
  return score.it > score.en ? 'it' : 'en';
}

/**
 * Il saluto di chi entra dopo aver parlato da ospite: nella lingua di quella conversazione
 * (se si riconosce), altrimenti quello già pronto nella lingua dell'app.
 */
export function guestBackGreeting(turns: GuestTurn[], name: string, fallback: string): string {
  const locale = guessTurnsLocale(turns);
  if (!locale) return fallback;
  return name ? translateIn(locale, 'fairy.guestBack', { name }) : translateIn(locale, 'fairy.guestBackNoName');
}
