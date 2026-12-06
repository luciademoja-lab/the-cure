/**
 * La conversazione di chi visita senza account: vive solo in questo browser.
 * Al primo ingresso con l'account entra nella chat, così Elayra se la ricorda.
 */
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
