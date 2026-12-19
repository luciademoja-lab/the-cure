import { describe, expect, it } from 'vitest';
import { guessTurnsLocale, guestBackGreeting } from '../lib/guestTurns';

const italiano = [
  { role: 'user' as const, content: 'sento di non star raggiungendo il mio potenziale perché non capisco quali sono i miei punti di forza' },
  { role: 'assistant' as const, content: 'Sentire di non riuscire a vedere i propri punti di forza è una fatica che pesa.' },
];
const english = [
  { role: 'user' as const, content: 'I feel stuck and I do not know what to do with my life' },
  { role: 'assistant' as const, content: 'That sounds heavy. What is the hardest part of it today?' },
];

describe('saluto dopo la chat da ospite', () => {
  it('riconosce la lingua della conversazione', () => {
    expect(guessTurnsLocale(italiano)).toBe('it');
    expect(guessTurnsLocale(english)).toBe('en');
    expect(guessTurnsLocale([{ role: 'user', content: '🙂' }])).toBeNull();
  });

  it('chat in italiano e app in inglese: il saluto è in italiano, con un solo passo', () => {
    const fallback = 'Here you are, Lucia. (english fallback)';
    const text = guestBackGreeting(italiano, 'Lucia', fallback);
    expect(text).toContain('Eccoti, Lucia.');
    expect(text).toContain('Un solo passo adesso');
    expect(text).not.toContain('Here you are');
  });

  it('chat in inglese: saluto in inglese', () => {
    expect(guestBackGreeting(english, 'Sam', 'fallback')).toContain('Here you are, Sam.');
  });

  it('senza nome il passo è dire come chiamarla, nella lingua della chat', () => {
    expect(guestBackGreeting(italiano, '', 'fallback')).toContain('Come vuoi che ti chiami?');
  });

  it('lingua non riconoscibile: resta il saluto nella lingua dell’app', () => {
    expect(guestBackGreeting([{ role: 'user', content: 'ok' }], 'Lucia', 'Ciao app')).toBe('Ciao app');
  });
});
