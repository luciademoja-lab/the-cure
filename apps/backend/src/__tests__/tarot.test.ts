import { describe, expect, it } from 'vitest';
import { describeCards, drawSpread, MAJOR_ARCANA, nextMonth, parseMonth, recentMonths } from '../tarot';

describe('mazzo dei tarocchi', () => {
  it('ha i 22 Arcani Maggiori con nomi nelle due lingue', () => {
    expect(MAJOR_ARCANA).toHaveLength(22);
    MAJOR_ARCANA.forEach((c, i) => {
      expect(c.id).toBe(i);
      expect(c.it && c.en && c.upright && c.reversed).toBeTruthy();
    });
  });

  it('estrae sempre tre carte diverse nelle tre posizioni', () => {
    for (let i = 0; i < 200; i++) {
      const spread = drawSpread();
      expect(spread.map((c) => c.position)).toEqual(['past', 'present', 'path']);
      expect(new Set(spread.map((c) => c.id)).size).toBe(3);
    }
  });

  it('scarta carte non valide quando le descrive', () => {
    const out = describeCards([{ id: 17, reversed: false, position: 'present' }, { id: 99, position: 'past' }, 'x']);
    expect(out).toEqual([{ id: 17, reversed: false, position: 'present', name: { it: 'La Stella', en: 'The Star' } }]);
  });

  it('accetta solo mesi tra un anno fa e oggi', () => {
    const now = new Date('2026-11-21T00:00:00Z');
    expect(parseMonth('2026-11', now)).toBe('2026-11-01');
    expect(parseMonth('2025-11', now)).toBe('2025-11-01');
    expect(parseMonth('2025-10', now)).toBeNull();
    expect(parseMonth('2026-12', now)).toBeNull();
    expect(parseMonth('2026-13', now)).toBeNull();
    expect(nextMonth('2026-12-01')).toBe('2027-01-01');
    expect(recentMonths(3, now)).toEqual(['2026-11', '2026-10', '2026-09']);
    expect(recentMonths(2, new Date('2026-01-05T00:00:00Z'))).toEqual(['2026-01', '2025-12']);
  });
});

import { isComplete, thinkingFor } from '../services/ai.service';

describe('isComplete', () => {
  it('rifiuta risposte vuote o interrotte dal filtro', () => {
    expect(isComplete('', 'end_turn')).toBe(false);
    expect(isComplete('Forse è la stessa che stamattina hai ch', 'refusal')).toBe(false);
    expect(isComplete('Benvenuta, Sophia. Oggi ti sei pres', 'max_tokens')).toBe(false);
  });
  it('accetta una risposta finita', () => {
    expect(isComplete('Ciao, Lucia.', 'end_turn')).toBe(true);
  });
});

describe('thinkingFor', () => {
  it('spegne il pensiero iniziale dei modelli 5.5', () => {
    expect(thinkingFor('claude-haiku-5-5')).toEqual({ thinking: { type: 'disabled' } });
    expect(thinkingFor('claude-sonnet-5-5')).toEqual({ thinking: { type: 'between_tools' } });
    expect(thinkingFor('claude-opus-4-1')).toEqual({});
  });
});

import { discoveryContext, stripMarks, visiblePages } from '../discovery';

describe('scoperta', () => {
  const esoteric = { done: [], esoteric: true };
  it('i Tarocchi si aprono da soli con la prima lettura (per chi ha un lato esoterico)', () => {
    expect(visiblePages({ discovered: ['journal'], hasTarotReading: true, access: esoteric })).toEqual(['journal', 'tarot']);
    expect(visiblePages({ discovered: ['journal'], hasTarotReading: true, access: { done: [], esoteric: false } })).toEqual(['journal']);
  });
  it('le stanze restano chiuse finché il Percorso non le apre, anche se già visitate', () => {
    const all = ['journal', 'diary', 'daily-light', 'path', 'tarot', 'synchronicities', 'forge', 'collective', 'plans'] as const;
    const facts = { discovered: [...all], hasTarotReading: true };
    expect(visiblePages({ ...facts, access: { done: [], esoteric: false } })).toEqual(['journal', 'diary', 'daily-light', 'path', 'plans']);
    expect(visiblePages({ ...facts, access: esoteric })).toContain('synchronicities');
    expect(visiblePages({ ...facts, access: { done: ['pace', 'salute'], esoteric: false } })).toContain('collective');
    expect(visiblePages({ ...facts, access: { done: ['pace', 'salute', 'liberta'], esoteric: false } })).not.toContain('forge');
    expect(visiblePages({ ...facts, access: { done: ['obiettivi', 'conoscenza', 'pace'], esoteric: false } })).toContain('forge');
    expect(visiblePages({ ...facts, access: { done: [], esoteric: false, all: true } })).toEqual([...all]);
    const ctx = discoveryContext({ ...facts, discovered: ['journal'], journalEntries: 5, activeDays: 9, access: { done: [], esoteric: false } });
    expect(ctx).toContain('STANZE ANCORA CHIUSE');
    expect(ctx).toContain('Tarocchi [tarot] (si apre se emerge il lato esoterico)');
    expect(ctx).toContain('La Forgia [forge] (si apre con tre ingredienti)');
    expect(ctx).toContain('Per la Forgia le mancano: Obiettivi e ideali degni, Conoscenza di sé, 1 ingrediente a scelta');
    expect(ctx).not.toContain('synchronicities: PRONTA');
    expect(ctx).not.toMatch(/Si possono aprire a richiesta: [^.]*Tarocchi/);
  });
  it('la Sincronicità è pronta solo con abbastanza pagine', () => {
    const base = { discovered: ['journal' as const], hasTarotReading: false, activeDays: 1, access: esoteric };
    expect(discoveryContext({ ...base, journalEntries: 1 })).toContain('synchronicities: NON ancora');
    expect(discoveryContext({ ...base, journalEntries: 3 })).toContain('synchronicities: PRONTA');
  });
  it('toglie i marcatori dai testi', () => {
    expect(stripMarks('Caspita.\n[[pausa]]\nCome stai?\n[[pagina:daily-light]]')).toBe('Caspita.\n\nCome stai?');
    expect(stripMarks('Brava.\n[[impegno:Chiamare]]\n[[esito:fatto]]\n[[gioco:porte]]\n[[traguardo:pace|Ho perdonato]]\n[[esoterico]]')).toBe('Brava.');
  });
});

import { nextGuideStep } from '../discovery';

describe('primi passi della guida', () => {
  const base = { discovered: ['journal' as const], hasTarotReading: false, activeDays: 1, journalEntries: 0, access: { done: [], esoteric: true } };
  it('segue l’ordine: Daily Light, poi la pagina di mezzanotte, poi i Tarocchi comparsi', () => {
    expect(nextGuideStep(base)).toContain('Daily Light');
    expect(nextGuideStep({ ...base, discovered: ['journal', 'daily-light'] })).toContain('mezzanotte');
    expect(nextGuideStep({ ...base, discovered: ['journal', 'daily-light'], journalEntries: 1, hasTarotReading: true })).toContain('Tarocchi');
    expect(nextGuideStep({ ...base, discovered: ['journal', 'daily-light'], journalEntries: 4 })).toContain('nessuno');
  });
});

import { localDay, pagePoints, pastDays } from '../diary';

describe('giorni del diario', () => {
  it('conta il giorno nel fuso della persona', () => {
    // 23:30 a Roma è già il giorno dopo in UTC+2... e ancora lo stesso giorno a Roma.
    expect(localDay('2026-11-23T22:30:00Z', 'Europe/Rome')).toBe('2026-11-23');
    expect(localDay('2026-11-23T23:30:00Z', 'Europe/Rome')).toBe('2026-11-24');
  });
  it('tiene solo i giorni finiti, dal più vecchio', () => {
    const now = new Date('2026-11-24T10:00:00Z');
    const m = (id: string, at: string) => ({ id, role: 'user' as const, content: id, created_at: at });
    const days = pastDays([m('a', '2026-11-22T10:00:00Z'), m('b', '2026-11-23T10:00:00Z'), m('c', '2026-11-24T09:00:00Z')], 'Europe/Rome', now);
    expect(days.map((d) => d.day)).toEqual(['2026-11-22', '2026-11-23']);
  });
  it('punti luce secondo quanto si scrive', () => {
    expect(pagePoints('x'.repeat(10))).toBe(5);
    expect(pagePoints('x'.repeat(300))).toBe(8);
    expect(pagePoints('x'.repeat(600))).toBe(13);
  });
});
