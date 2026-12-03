import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitElayra } from '../components/molecules/ElayraBubbles';
import { BookReader } from '../components/book/BookReader';
import { DayCard } from '../components/fairy/DayCard';
import { I18nProvider } from '../i18n/I18nProvider';
import { fakeSupabase } from '../test/setup';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('Specchio Quantico in chat', () => {
  it('il segno del capitolo diventa un pulsante e sparisce dal testo', () => {
    expect(splitElayra('Lumira ha vissuto qualcosa di simile. [[capitolo:cap-iii]]')).toEqual([
      { text: 'Lumira ha vissuto qualcosa di simile.', pages: [], chapters: ['cap-iii'] },
    ]);
  });
});

describe('il lettore del libro', () => {
  beforeEach(() => fakeSupabase.signInAs());
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('apre il capitolo proposto oggi, con titoletti, e la nota dell’autrice', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/book/nota')) return json({ chapter: { slug: 'nota', title: "Nota dell'autrice", body: 'Leggi con calma.' }, book: 'Specchio Quantico' });
      if (url.includes('/api/book/cap-iii/open')) {
        expect(init?.method).toBe('POST');
        expect(JSON.parse(String(init?.body))).toEqual({ day: '2026-12-03' });
        return json({ chapter: { slug: 'cap-iii', title: 'Capitolo III', body: 'Primo paragrafo.\n\n## Un titoletto\n\nSecondo paragrafo.' }, day: '2026-12-03' });
      }
      throw new Error(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <BookReader slug="cap-iii" day="2026-12-03" open onClose={onClose} />
      </I18nProvider>
    );
    expect(await screen.findByRole('heading', { name: 'Capitolo III' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Un titoletto' })).toBeInTheDocument();
    expect(screen.getByText('Secondo paragrafo.')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: "The author's note" }));
    expect(screen.getByText('Leggi con calma.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close the book' }));
    expect(onClose).toHaveBeenCalledWith({ slug: 'cap-iii', title: 'Capitolo III', day: '2026-12-03' });
  });
});

describe('il capitolo letto come appendice del giorno', () => {
  beforeEach(() => fakeSupabase.signInAs());
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('nella scheda del giorno si riapre il capitolo letto quel giorno', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/book/reads')) return json({ book: 'Specchio Quantico', reads: [{ slug: 'cap-iii', day: '2026-12-03', title: 'Capitolo III' }] });
      if (url.includes('/api/book/nota')) return json({ chapter: { slug: 'nota', title: 'Nota', body: 'x' } });
      if (url.includes('/api/book/cap-iii')) return json({ chapter: { slug: 'cap-iii', title: 'Capitolo III', body: 'Il testo del capitolo.' }, day: '2026-12-03' });
      return json({ days: [{ day: '2026-12-03', morning: null, evening: null, tarot: null }], hasMore: false });
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <DayCard />
      </I18nProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Your day' }));
    await user.click(await screen.findByRole('button', { name: 'Capitolo III' }));
    expect(await screen.findByText('Il testo del capitolo.')).toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/api/book/cap-iii'))).toBe(true));
  });
});
