import { createHmac, timingSafeEqual } from 'crypto';
import { config } from './config';

/**
 * Il promemoria del mattino: poche righe, la domanda della Daily Light, un pulsante per scrivere a Elayra
 * e, in fondo, il modo per non riceverlo più con un clic.
 */

/** Una domanda diversa per ogni giorno della settimana (0 = domenica). */
const QUESTIONS = [
  'Cosa vuoi lasciare andare prima che inizi la settimana?',
  'Qual è la tua intenzione di oggi? Bastano due righe.',
  'Che cosa ti farebbe sentire fiera di te, stasera?',
  'Come ti svegli, oggi, davvero?',
  "C'è una cosa piccola che puoi fare per te, oggi?",
  'Cosa vuoi portare con te in questa giornata, e cosa no?',
  'Se oggi avesse una parola sola, quale sarebbe?',
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Il segno che rende sicuro il link per disattivare: nessuno può spegnere il promemoria di un altro. */
export function reminderToken(userId: string): string {
  return createHmac('sha256', `${config.supabaseSecretKey}|morning-reminder`).update(userId).digest('hex').slice(0, 32);
}
export function reminderTokenOk(userId: string, token: string): boolean {
  const a = Buffer.from(reminderToken(userId));
  const b = Buffer.from(String(token || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function morningEmail(opts: { nickname?: string | null; userId: string; apiUrl: string; now?: Date }) {
  const day = (opts.now ?? new Date()).getUTCDay();
  const question = QUESTIONS[day];
  const hello = opts.nickname?.trim() ? `Buongiorno ${opts.nickname.trim()}.` : 'Buongiorno.';
  const write = `${config.appUrl}/journal?light=1`;
  const stop = `${opts.apiUrl.replace(/\/$/, '')}/api/reminders/unsubscribe?u=${encodeURIComponent(opts.userId)}&t=${reminderToken(opts.userId)}`;
  const subject = question;
  const text = `${hello}\n\nPrima che la giornata ti prenda: ${question}\n\nScrivilo a Elayra: ${write}\n\n—\nRicevi questa email perché hai attivato il promemoria del mattino. Per non riceverla più: ${stop}`;
  const html = `<!doctype html><html lang="it"><body style="margin:0;padding:0;background:#f6efe2;">
<div style="max-width:520px;margin:0 auto;padding:36px 24px;font-family:Georgia,'Times New Roman',serif;color:#2b2723;">
  <p style="font-size:17px;line-height:1.6;margin:0 0 14px;">${esc(hello)}</p>
  <p style="font-size:22px;line-height:1.4;font-style:italic;margin:0 0 26px;color:#5a3a10;">${esc(question)}</p>
  <p style="margin:0 0 34px;"><a href="${esc(write)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#2b2723;color:#fbf3e2;text-decoration:none;font-family:Arial,sans-serif;font-size:15px;">Scrivilo a Elayra</a></p>
  <p style="font-family:Arial,sans-serif;font-size:12px;line-height:1.5;color:#8a8076;margin:0;">Ricevi questa email perché hai attivato il promemoria del mattino. <a href="${esc(stop)}" style="color:#8a8076;">Non riceverla più</a>.</p>
</div></body></html>`;
  return { subject, text, html, headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}
