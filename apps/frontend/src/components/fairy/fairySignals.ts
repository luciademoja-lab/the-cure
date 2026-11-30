/** Le pose della fata. */
export type FairyPose =
  | 'sleep'
  | 'stretch'
  | 'serene'
  | 'happy'
  | 'sad'
  | 'compassion'
  | 'curious'
  | 'energetic'
  | 'think'
  | 'yogi'
  | 'listen'
  | 'wave';

export type FairyMood = 'serene' | 'happy' | 'sad' | 'compassion' | 'curious' | 'energetic';

const MOODS: Record<string, FairyMood> = {
  felice: 'happy',
  happy: 'happy',
  triste: 'sad',
  sad: 'sad',
  compassionevole: 'compassion',
  compassionate: 'compassion',
  curiosa: 'curious',
  curioso: 'curious',
  curious: 'curious',
  energica: 'energetic',
  energico: 'energetic',
  energetic: 'energetic',
  serena: 'serene',
  sereno: 'serene',
  serene: 'serene',
};

/**
 * I segnali nascosti che Elayra manda alla fata insieme alla risposta:
 * [[umore:X]] per la posa e [[saluto]] quando la conversazione si chiude.
 */
export function fairySignals(content: string): { mood: FairyMood | null; goodbye: boolean } {
  let mood: FairyMood | null = null;
  for (const m of content.matchAll(/\[\[\s*umore\s*:\s*([^\]\s]+)\s*\]\]/gi)) {
    mood = MOODS[m[1].toLowerCase()] ?? mood;
  }
  return { mood, goodbye: /\[\[\s*saluto\s*\]\]/i.test(content) };
}
